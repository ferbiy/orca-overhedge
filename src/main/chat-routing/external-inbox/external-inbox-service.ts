// Overhedge: the external inbox on this host: its file, its delivery loop and what the RPC methods
// call. The file is opened only once a principal exists (or at startup when it already does), so a
// host that never used the inbox carries nothing. See OVERHEDGE.md, "External inbox".
import {
  EXTERNAL_INBOX_ADAPTERS,
  EXTERNAL_INBOX_LIMITS,
  EXTERNAL_INBOX_METHODS,
  EXTERNAL_INBOX_SOURCES,
  EXTERNAL_INBOX_VERSION,
  type ExternalInboxCapabilities,
  type ExternalInboxEnqueueResult,
  type ExternalInboxRequest,
  type ExternalInboxRouteView,
  type ExternalInboxStatusResult
} from '../../../shared/chat-routing/external-inbox-contract'
import { principalKeyMatches } from '../../../shared/chat-routing/external-inbox-key'
import { openExternalInboxDb, type ExternalInboxDb } from './external-inbox-db'
import { enqueueExternalRecords } from './external-inbox-intake'
import { refusal } from './external-inbox-intake-plan'
import {
  addPrincipal,
  addRoute,
  ExternalInboxRouteError,
  listRoutes,
  readPrincipal,
  readRoute,
  rebindRoute,
  removeRoute,
  rotatePrincipalKey,
  routeView,
  type RouteBinding
} from './external-inbox-routes'
import { pruneFinishedBodies } from './external-inbox-batches'
import { ExternalInboxDelivery, type DeliveryClock } from './external-inbox-delivery'
import type { ExternalInboxChatPort } from './external-inbox-chat-port'
import { readExternalInboxStatus } from './external-inbox-status'

export const EXTERNAL_INBOX_CAPABILITIES: ExternalInboxCapabilities = {
  version: EXTERNAL_INBOX_VERSION,
  methods: Object.values(EXTERNAL_INBOX_METHODS),
  sources: [...EXTERNAL_INBOX_SOURCES],
  adapters: [...EXTERNAL_INBOX_ADAPTERS],
  limits: EXTERNAL_INBOX_LIMITS,
  cross_host: false,
  states: [
    'accepted_pending',
    'held',
    'submitted',
    'turn_started',
    'turn_finished',
    'refused',
    'fenced',
    'outcome_unknown'
  ]
}

const PRUNE_EVERY_MS = 6 * 60 * 60 * 1000

export class ExternalInboxService {
  readonly db: ExternalInboxDb
  readonly delivery: ExternalInboxDelivery
  private readonly now: () => number
  private lastPrune = 0

  constructor(
    path: string,
    readonly port: ExternalInboxChatPort,
    options: { clock?: DeliveryClock; pollMs?: number; log?: (line: string) => void } = {}
  ) {
    this.db = openExternalInboxDb(path)
    this.now = options.clock ? () => options.clock!.now() : () => Date.now()
    this.delivery = new ExternalInboxDelivery(this.db, port, options)
  }

  start(): void {
    this.prune()
    this.delivery.start()
  }

  close(): void {
    this.delivery.stop()
    this.db.close()
  }

  addPrincipal(input: { principal: string; source: string; keyHash: string }): void {
    addPrincipal(this.db, input, this.now())
  }

  rotatePrincipal(input: { principal: string; keyHash: string }): void {
    rotatePrincipalKey(this.db, input, this.now())
  }

  addRoute(input: {
    routeId: string
    principal: string
    binding: RouteBinding
  }): ExternalInboxRouteView {
    const route = addRoute(this.db, input, this.now())
    return this.view(route.route_id)
  }

  rebindRoute(input: { routeId: string; binding: RouteBinding; carry: boolean }): {
    route: ExternalInboxRouteView
    carried: number
  } {
    const { carried } = rebindRoute(this.db, input, this.now())
    this.delivery.kick()
    return { route: this.view(input.routeId), carried }
  }

  removeRoute(routeId: string): ExternalInboxRouteView {
    removeRoute(this.db, routeId, this.now())
    return this.view(routeId)
  }

  listRoutes(): ExternalInboxRouteView[] {
    return listRoutes(this.db).map((route) => this.view(route.route_id))
  }

  private view(routeId: string): ExternalInboxRouteView {
    const route = readRoute(this.db, routeId)
    if (!route) {
      throw new ExternalInboxRouteError('route_unknown', `No route ${routeId}.`)
    }
    return routeView(this.db, route, readPrincipal(this.db, route.principal)?.source ?? 'slack')
  }

  /** The key decides the principal; the route must be that principal's. */
  private authenticate(routeId: string, key: string, source?: string) {
    const route = readRoute(this.db, routeId)
    const principal = route ? readPrincipal(this.db, route.principal) : null
    if (!route || !principal || !principalKeyMatches(key, principal.key_hash)) {
      // One answer for an unknown route and a wrong key: neither tells which routes exist.
      return null
    }
    if (source !== undefined && principal.source !== source) {
      return 'source_mismatch' as const
    }
    return { route, principal }
  }

  enqueue(input: { request: ExternalInboxRequest; key: string }): ExternalInboxEnqueueResult {
    const auth = this.authenticate(input.request.route_id, input.key, input.request.source)
    if (auth === null) {
      return refusal('unauthorized', 'This key does not open that route.')
    }
    if (auth === 'source_mismatch') {
      return refusal('source_mismatch', `Route ${input.request.route_id} takes another source.`)
    }
    let result: ExternalInboxEnqueueResult
    try {
      result = enqueueExternalRecords(
        this.db,
        { principal: auth.principal.principal, request: input.request },
        this.now()
      )
    } catch {
      return refusal(
        'storage_unavailable',
        'The inbox could not commit the records (storage error); retry later.',
        { retryable: true }
      )
    }
    if (result.status === 'accepted' && !result.replayed) {
      this.delivery.kick()
    }
    return result
  }

  async status(input: {
    routeId?: string
    key: string
    receiptId?: string
    externalIds?: readonly string[]
  }): Promise<ExternalInboxStatusResult | null> {
    const routeId =
      input.routeId ?? (input.receiptId ? this.receiptRoute(input.receiptId) : undefined)
    const auth = routeId ? this.authenticate(routeId, input.key) : null
    if (!auth || auth === 'source_mismatch') {
      return null
    }
    this.prune()
    return readExternalInboxStatus(this.db, {
      route: auth.route,
      source: auth.principal.source,
      ...(input.receiptId ? { receiptId: input.receiptId } : {}),
      ...(input.externalIds ? { externalIds: input.externalIds } : {}),
      wait: this.delivery.waitOf(auth.route.route_id),
      port: this.port
    })
  }

  private receiptRoute(receiptId: string): string | undefined {
    const query = this.db.prepare('SELECT route_id FROM receipts WHERE receipt_id = ?')
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the query selects columns of the inbox schema (external-inbox-db.ts); the type names that projection.
    const row = query.get(receiptId) as { route_id: string } | undefined
    return row?.route_id
  }

  /** Bodies of long-finished turns only; pending input and every dedup key are never pruned. */
  prune(): void {
    const now = this.now()
    if (now - this.lastPrune < PRUNE_EVERY_MS) {
      return
    }
    this.lastPrune = now
    try {
      pruneFinishedBodies(this.db, now, EXTERNAL_INBOX_LIMITS.finishedBodyRetentionMs)
    } catch {
      // Pruning is housekeeping; it never blocks intake or delivery.
    }
  }
}
