// Overhedge: external inbox test fixture: a real inbox file in a temp dir, a manual clock and a
// fake chat port whose ledger and turns the test drives. See OVERHEDGE.md, "External inbox".
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AgentWaitVerdict } from '#shared/agent-conversations/agent-conversation-contracts'
import type {
  ExternalInboxRecordInput,
  ExternalInboxRequest
} from '#shared/chat-routing/external-inbox-contract'
import { newPrincipalKey, principalKeyHash } from '#shared/chat-routing/external-inbox-key'
import type {
  AdmissionCheck,
  BatchTarget,
  BindingCheck,
  ChatSendOutcome,
  ExternalInboxChatPort,
  Readiness
} from './external-inbox-chat-port'
import { removeTreeKeepingLinkTargetsSync } from '#shared/file-write/windows-transient-lock-removal'
import type { DeliveryClock } from './external-inbox-delivery'
import type { RouteBinding } from './external-inbox-routes'
import { ExternalInboxService } from './external-inbox-service'

export const T0 = 1_796_475_600_000

/** Timers are never fired by themselves: tests call `delivery.runOnce()`. */
export class ManualClock implements DeliveryClock {
  constructor(public t = T0) {}
  now(): number {
    return this.t
  }
  advance(ms: number): void {
    this.t += ms
  }
  setTimeout(): unknown {
    return null
  }
  clearTimeout(): void {}
}

export type SendMode =
  | 'admit'
  | 'refuse'
  | 'unknown'
  /** The chat takes the batch, then the answer is lost (crash after admission). */
  | 'admit_then_lose'
  /** The call never returns and the chat never took it (crash before the chat saw it). */
  | 'hang'
  /** The call never returns although the chat took it. */
  | 'admit_then_hang'
  | 'epoch_moved'

export class FakeChat implements ExternalInboxChatPort {
  binding_: BindingCheck = { kind: 'ok', fence: 7, epoch: 'e1' }
  readiness_: Readiness = { kind: 'eligible' }
  mode: SendMode = 'admit'
  /** The chat's ledger: operation id -> prompt it admitted. */
  readonly ledger = new Map<string, string>()
  readonly sends: BatchTarget[] = []
  readonly turns = new Map<string, AgentWaitVerdict>()
  ledgerUnreadable = false
  private ids = 0

  async binding(): Promise<BindingCheck> {
    return this.binding_
  }
  async readiness(): Promise<Readiness> {
    return this.readiness_
  }
  async admission(_sessionId: string, operationId: string): Promise<AdmissionCheck> {
    if (this.ledgerUnreadable) {
      return 'unreadable'
    }
    return this.ledger.has(operationId) ? 'accepted' : 'absent'
  }
  send(target: BatchTarget): Promise<ChatSendOutcome> {
    this.sends.push(target)
    const admit = (): void => {
      const earlier = this.ledger.get(target.operationId)
      if (earlier !== undefined && earlier !== target.prompt) {
        throw new Error('operation id reused with another prompt')
      }
      this.ledger.set(target.operationId, target.prompt)
    }
    switch (this.mode) {
      case 'admit':
        admit()
        return Promise.resolve({
          kind: 'admitted',
          queued: this.readiness_.kind === 'busy',
          commandFp: `fp:${target.operationId}`
        })
      case 'refuse':
        return Promise.resolve({ kind: 'refused', reason: 'send_blocked' })
      case 'unknown':
        return Promise.resolve({ kind: 'unknown', reason: 'agent_session_operation_unknown' })
      case 'admit_then_lose':
        admit()
        return Promise.resolve({ kind: 'unknown', reason: 'agent_session_operation_unknown' })
      case 'hang':
        return new Promise(() => undefined)
      case 'admit_then_hang':
        admit()
        return new Promise(() => undefined)
      case 'epoch_moved':
        return Promise.resolve({ kind: 'fenced', reason: 'context_replaced' })
    }
  }
  async verdict(target: BatchTarget): Promise<AgentWaitVerdict> {
    return this.turns.get(target.operationId) ?? { status: 'timed_out', stage: 'submitted' }
  }
  mintOperationId(): string {
    this.ids += 1
    return `op-${this.ids}`
  }
  /** Prompts the chat admitted, in order. */
  admitted(): string[] {
    return [...this.ledger.values()]
  }
  finishAll(outcome: 'success' | 'failure' = 'success'): void {
    for (const id of this.ledger.keys()) {
      this.turns.set(id, { status: 'done', turn: 'own', outcome })
    }
  }
}

export const BINDING: RouteBinding = {
  chatLabel: 'maestro',
  orcaSessionId: 'orca-maestro',
  sessionId: 'session-1',
  epoch: 'e1',
  agent: 'claude',
  workspace: null,
  hostLabel: 'local'
}

export type Rig = {
  dir: string
  path: string
  clock: ManualClock
  chat: FakeChat
  service: ExternalInboxService
  key: string
  routeId: string
  reopen(): ExternalInboxService
  dispose(): void
}

/** A principal and an active route on a fresh inbox file. */
export function createInboxRig(options: { routeId?: string } = {}): Rig {
  const dir = mkdtempSync(join(tmpdir(), 'oh-external-inbox-'))
  const path = join(dir, 'inbox.sqlite')
  const clock = new ManualClock()
  const chat = new FakeChat()
  const key = newPrincipalKey()
  const routeId = options.routeId ?? 'maestro-slack'
  const rig: Rig = {
    dir,
    path,
    clock,
    chat,
    key,
    routeId,
    service: new ExternalInboxService(path, chat, { clock }),
    reopen() {
      rig.service.close()
      rig.service = new ExternalInboxService(path, rig.chat, { clock })
      return rig.service
    },
    dispose() {
      try {
        rig.service.close()
      } catch {
        // already closed
      }
      removeTreeKeepingLinkTargetsSync(dir)
    }
  }
  rig.service.addPrincipal({ principal: 'kit', source: 'slack', keyHash: principalKeyHash(key) })
  rig.service.addRoute({ routeId, principal: 'kit', binding: BINDING })
  return rig
}

/** One Slack message, n-th of its channel; overrides win. */
export function slackRecord(
  n: number,
  overrides: Partial<ExternalInboxRecordInput> = {}
): ExternalInboxRecordInput {
  const ts = `1796475600.${String(n).padStart(6, '0')}`
  return {
    external_id: `T1:A1:Ev${n}:maestro`,
    message_version_id: `T1:C1:${ts}:${ts}:maestro`,
    source_event_id: `Ev${n}`,
    team_id: 'T1',
    receiving_app_id: 'A1',
    channel_id: 'C1',
    message_ts: ts,
    author: { user_id: 'U1' },
    text: `message ${n}`,
    ...overrides
  }
}

export function request(
  rig: Pick<Rig, 'routeId'>,
  records: ExternalInboxRecordInput[],
  generation = 1
): ExternalInboxRequest {
  return {
    version: 1,
    source: 'slack',
    route_id: rig.routeId,
    route_generation: generation,
    records
  }
}

/** The texts a prompt carries, in its order. */
export function textsOf(prompt: string): string[] {
  return (
    prompt
      .split('\n')
      .filter((line) => line.startsWith('{'))
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test-only narrowing of a value this test built or a row of the inbox schema.
      .map((line) => (JSON.parse(line) as { text: string }).text)
  )
}

/** Lets pending promise callbacks run. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setImmediate(resolve))
  }
}
