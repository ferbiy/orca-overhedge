// Overhedge: external inbox delivery. One pass per route at a time: settle the open batch first
// (reconcile its saved operation with the chat's ledger before any resend), then, once the fixed
// window has elapsed and the chat is free, seal the next batch and hand it over with queue
// delivery (never a steer). Holds a person must lift are never cleared here. See OVERHEDGE.md,
// "External inbox".
import { EXTERNAL_INBOX_LIMITS } from '../../../shared/chat-routing/external-inbox-contract'
import type { ExternalInboxDb } from './external-inbox-db'
import {
  beginAttempt,
  markAdmitted,
  markFencedBeforeAdmission,
  markRefused,
  releaseBatchRecords,
  markUnknown,
  openBatch,
  pendingCount,
  routesWithWork,
  sealBatch,
  type BatchRow
} from './external-inbox-batches'
import { fenceRoute, readRoute, type RouteRow } from './external-inbox-routes'
import type { BindingCheck, ExternalInboxChatPort } from './external-inbox-chat-port'
import { refreshBatchTurn, turnBlocksNextBatch } from './external-inbox-turns'

export type DeliveryClock = {
  now(): number
  setTimeout(callback: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

const REAL_CLOCK: DeliveryClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => {
    const handle = setTimeout(callback, ms)
    handle.unref?.()
    return handle
  },
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handle passed back is the one this clock returned from setTimeout.
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
}

/** Why a route's pending records wait, for status: `held` needs a person; `waiting` does not. */
export type RouteWait = { kind: 'held' | 'waiting'; reason: string }

const MAX_REFUSAL_BACKOFF_MS = 5 * 60_000

export function refusalBackoffMs(attempt: number): number {
  return Math.min(MAX_REFUSAL_BACKOFF_MS, 5_000 * 2 ** Math.max(0, attempt - 1))
}

export class ExternalInboxDelivery {
  private readonly clock: DeliveryClock
  private readonly pollMs: number
  private readonly waits = new Map<string, RouteWait>()
  private timer: unknown = null
  private running: Promise<void> | null = null
  private again = false
  private stopped = false
  private unsubscribe: (() => void) | null = null
  private readonly log: (line: string) => void

  constructor(
    private readonly db: ExternalInboxDb,
    private readonly port: ExternalInboxChatPort,
    options: { clock?: DeliveryClock; pollMs?: number; log?: (line: string) => void } = {}
  ) {
    this.clock = options.clock ?? REAL_CLOCK
    this.pollMs = options.pollMs ?? 1_500
    this.log = options.log ?? (() => undefined)
  }

  start(): void {
    this.stopped = false
    this.unsubscribe = this.port.onChange?.(() => this.kick()) ?? null
    this.kick()
  }

  stop(): void {
    this.stopped = true
    this.unsubscribe?.()
    this.unsubscribe = null
    if (this.timer !== null) {
      this.clock.clearTimeout(this.timer)
      this.timer = null
    }
  }

  waitOf(routeId: string): RouteWait | undefined {
    return this.waits.get(routeId)
  }

  /** Looks at every route with work soon; a kick during a pass runs one more pass after it. */
  kick(): void {
    if (this.stopped) {
      return
    }
    this.arm(0)
  }

  /** One pass over every route with work; resolves when it is done. */
  async runOnce(): Promise<void> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = (async () => {
      do {
        this.again = false
        for (const route of routesWithWork(this.db)) {
          try {
            await this.pass(route.route_id)
          } catch (error) {
            this.log(
              `[overhedge:external-inbox] pass failed route=${route.route_id} error=${errorCode(error)}`
            )
          }
        }
      } while (this.again && !this.stopped)
    })()
    try {
      await this.running
    } finally {
      this.running = null
      this.rearm()
    }
  }

  private arm(ms: number): void {
    if (this.timer !== null) {
      this.clock.clearTimeout(this.timer)
    }
    this.timer = this.clock.setTimeout(() => {
      this.timer = null
      void this.runOnce()
    }, ms)
  }

  /** Next look: a window's end, or a poll while anything is owed. */
  private rearm(): void {
    if (this.stopped) {
      return
    }
    const routes = routesWithWork(this.db)
    if (routes.length === 0) {
      return
    }
    const now = this.clock.now()
    const windowEnds = routes
      .filter((route) => route.window_started_at !== null && route.state === 'active')
      .map((route) => route.window_started_at! + EXTERNAL_INBOX_LIMITS.windowMs - now)
      .filter((ms) => ms > 0)
    this.arm(Math.max(0, Math.min(this.pollMs, ...windowEnds)))
  }

  private async pass(routeId: string): Promise<void> {
    const route = readRoute(this.db, routeId)
    if (!route || route.state === 'removed') {
      return
    }
    const open = openBatch(this.db, routeId)
    if (open) {
      await this.settleOpen(route, open)
      return
    }
    const blocking = await refreshBatchTurn(this.db, this.port, routeId)
    if (blocking && turnBlocksNextBatch(blocking)) {
      this.waits.set(routeId, { kind: 'waiting', reason: 'previous_batch_not_started' })
      return
    }
    if (route.state === 'fenced' || pendingCount(this.db, routeId) === 0) {
      return
    }
    const now = this.clock.now()
    if (
      route.window_started_at !== null &&
      now < route.window_started_at + EXTERNAL_INBOX_LIMITS.windowMs
    ) {
      this.waits.set(routeId, { kind: 'waiting', reason: 'window' })
      return
    }
    const chat = await this.ready(route)
    if (chat === null) {
      return
    }
    const batch = sealBatch(this.db, { routeId, now, epoch: chat.epoch })
    if (batch) {
      await this.attempt(route, batch, chat.fence, null)
    }
  }

  /** The route's chat as it stands: its fence and epoch when a batch may go now, else null (the
   *  wait is noted for status). */
  private async ready(route: RouteRow): Promise<{ fence: number; epoch: string } | null> {
    const binding: BindingCheck = await this.port
      .binding({ orcaSessionId: route.orca_session_id, sessionId: route.session_id })
      .catch(() => ({ kind: 'unavailable' as const, reason: 'binding_unreadable' }))
    if (binding.kind === 'fenced') {
      fenceRoute(this.db, route.route_id, binding.reason, this.clock.now())
      this.waits.set(route.route_id, { kind: 'held', reason: binding.reason })
      this.log(
        `[overhedge:external-inbox] route fenced route=${route.route_id} reason=${binding.reason}`
      )
      return null
    }
    if (binding.kind === 'unavailable') {
      this.waits.set(route.route_id, { kind: 'waiting', reason: binding.reason })
      return null
    }
    const readiness = await this.port
      .readiness(route.session_id)
      .catch(() => ({ kind: 'held' as const, reason: 'chat_unreadable' }))
    if (readiness.kind === 'busy') {
      this.waits.set(route.route_id, { kind: 'waiting', reason: 'chat_busy' })
      return null
    }
    if (readiness.kind === 'held' || readiness.kind === 'waiting') {
      this.waits.set(route.route_id, { kind: readiness.kind, reason: readiness.reason })
      return null
    }
    this.waits.delete(route.route_id)
    return { fence: binding.fence, epoch: binding.epoch }
  }

  /** A batch sealed before, or one the chat refused or could not answer for. */
  private async settleOpen(route: RouteRow, batch: BatchRow): Promise<void> {
    const now = this.clock.now()
    if (batch.next_attempt_at !== null && now < batch.next_attempt_at) {
      return
    }
    let reuse: string | null = null
    if (batch.operation_id) {
      const admitted = await this.port
        .admission(batch.session_id, batch.operation_id)
        .catch(() => 'unreadable' as const)
      if (admitted === 'accepted') {
        markAdmitted(this.db, batch.batch_id, { queued: false, commandFp: null, now })
        return
      }
      if (admitted === 'mismatch' || admitted === 'unreadable') {
        // Never resent while the chat's ledger can't rule out that it took this batch.
        markUnknown(this.db, batch.batch_id, `admission_${admitted}`, now + this.pollMs)
        return
      }
      // Absent: a sealed or unanswered attempt may go again under the same id; a refused one
      // is definitely not admitted and takes a new id.
      reuse = batch.state === 'refused' ? null : batch.operation_id
    }
    const chat = await this.ready(route)
    if (chat === null) {
      const current = readRoute(this.db, route.route_id)
      if (current?.state === 'fenced') {
        markFencedBeforeAdmission(this.db, batch.batch_id, current.reason ?? 'route_fenced')
      }
      return
    }
    if (chat.epoch !== batch.epoch) {
      // Same chat, replaced context (a rewind): the unsent batch is kept as evidence and its
      // records go back to the queue, to be sealed again against the context as it is now.
      releaseBatchRecords(this.db, batch.batch_id, 'context_replaced')
      return
    }
    await this.attempt(route, batch, chat.fence, reuse)
  }

  private async attempt(
    route: RouteRow,
    sealed: BatchRow,
    fence: number,
    reuse: string | null
  ): Promise<void> {
    const now = this.clock.now()
    const batch = beginAttempt(this.db, sealed.batch_id, {
      operationId: reuse ?? this.port.mintOperationId(now),
      fence
    })
    const outcome = await this.port
      .send({
        sessionId: batch.session_id,
        epoch: batch.epoch,
        operationId: batch.operation_id!,
        fence,
        prompt: batch.prompt,
        routeId: route.route_id,
        batchId: batch.batch_id
      })
      .catch(() => ({ kind: 'unknown' as const, reason: 'send_threw' }))
    const after = this.clock.now()
    switch (outcome.kind) {
      case 'admitted':
        markAdmitted(this.db, batch.batch_id, {
          queued: outcome.queued,
          commandFp: outcome.commandFp,
          now: after
        })
        this.log(
          `[overhedge:external-inbox] batch admitted route=${route.route_id} batch=${batch.batch_id} records=${batch.record_count} queued=${outcome.queued}`
        )
        return
      case 'refused':
        markRefused(
          this.db,
          batch.batch_id,
          outcome.reason,
          after + refusalBackoffMs(batch.attempt)
        )
        this.log(
          `[overhedge:external-inbox] batch refused route=${route.route_id} batch=${batch.batch_id} reason=${outcome.reason}`
        )
        return
      case 'fenced':
        // The epoch moved between seal and send; settleOpen re-checks the route on the next pass.
        markUnknown(this.db, batch.batch_id, outcome.reason, after)
        return
      case 'unknown':
        markUnknown(this.db, batch.batch_id, outcome.reason, after + this.pollMs)
    }
  }
}

function errorCode(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown'
}
