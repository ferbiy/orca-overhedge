// Overhedge: what the external inbox needs from the chat a route binds. The real port reads the
// native chat host (external-inbox-host-port.ts); tests use a fake. See OVERHEDGE.md, "External inbox".
import type { AgentWaitVerdict } from '../../../shared/agent-conversations/agent-conversation-contracts'

export type BindingCheck =
  /** The chat's current lease fence and context epoch, which the next batch is sealed against. */
  | { kind: 'ok'; fence: number; epoch: string }
  /** The chat the route names is gone or changed: delivery stops until a rebind. */
  | { kind: 'fenced'; reason: string }
  /** Not checkable now (host not ready, journal unreadable): try again later. */
  | { kind: 'unavailable'; reason: string }

export type Readiness =
  | { kind: 'eligible' }
  /** A turn is running: records wait for its end. */
  | { kind: 'busy' }
  /** Something only a person (or the chat itself) lifts: a question or permission, a Stop, a
   *  failure pause, a send block, or the chat is not open. */
  | { kind: 'held'; reason: string }
  /** Not ready yet for a reason no person needs to act on (host starting, journal unreadable). */
  | { kind: 'waiting'; reason: string }

export type AdmissionCheck = 'accepted' | 'absent' | 'mismatch' | 'unreadable'

export type ChatSendOutcome =
  | { kind: 'admitted'; queued: boolean; commandFp: string | null }
  /** Definitely not admitted (the chat said so). */
  | { kind: 'refused'; reason: string }
  | { kind: 'fenced'; reason: string }
  /** The chat could not say whether it took the message. */
  | { kind: 'unknown'; reason: string }

export type BatchTarget = {
  sessionId: string
  epoch: string
  operationId: string
  fence: number
  prompt: string
  routeId: string
  batchId: string
}

export type ExternalInboxChatPort = {
  /** Is the route still bound to the same running session and context? */
  binding(route: { orcaSessionId: string; sessionId: string }): Promise<BindingCheck>
  readiness(sessionId: string): Promise<Readiness>
  /** What the chat's own operation ledger holds for an attempt. */
  admission(sessionId: string, operationId: string): Promise<AdmissionCheck>
  send(target: BatchTarget): Promise<ChatSendOutcome>
  /** The admitted batch's turn, as `orca agent wait` judges it. */
  verdict(target: BatchTarget & { commandFp: string | null }): Promise<AgentWaitVerdict>
  /** A fresh operation id in the chat's own shape. */
  mintOperationId(now: number): string
  /** Told when chats change, so waiting routes are looked at again; returns its unsubscribe. */
  onChange?(listener: () => void): () => void
}
