// Overhedge: the external inbox's port onto this host's native chats, built only from upstream's
// own send path (sendAgentTurn with queue delivery, as `orca agent send` without --now), its hold
// facts (as mail idle wake reads them), its operation ledger and `orca agent wait`'s verdict. See
// OVERHEDGE.md, "External inbox".
import type { AgentJournalMessageItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentMessageSource } from '../../../shared/agent-session/journal/agent-session-message-source'
import { agentSessionSendBodyFingerprint } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import {
  getStructuredAgentSessionHost,
  onStructuredAgentSessionHostChanged
} from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-host'
import {
  conversationRecordReader,
  resolveLineageRunningSession
} from '../../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { readStructuredMailAdmitFacts } from '../../runtime/orchestration/mailbox/structured-pointer/structured-mailbox-pointer-host'
import { mintAgentSessionOperationId } from '../../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import { sendAgentTurn } from '../../runtime/orchestration/turn-delivery/send-agent-turn'
import { readAgentSendVerdict } from '../../runtime/agent-conversations/agent-conversation-wait-verdict'
import type { BatchTarget, ExternalInboxChatPort, Readiness } from './external-inbox-chat-port'

/** Scopes the chat's operation ledger to one route, so its sends never spend another sender's budget. */
export function externalInboxCallerKey(routeId: string): string {
  return `overhedge-external-inbox:${routeId}`
}

/** Shown as the message's sender in the chat (never the person's), and kept in its journal. */
export function externalInboxSource(routeId: string): AgentMessageSource {
  return {
    kind: 'agent',
    senders: [
      {
        party: { address: `external-inbox:${routeId}`, terminalHandle: null, orcaSessionId: null },
        name: `External inbox (${routeId})`,
        relation: 'none'
      }
    ],
    orchestration: null
  }
}

export function externalInboxBody(routeId: string, prompt: string): AgentJournalMessageItem {
  return {
    kind: 'message',
    role: 'user',
    blocks: [{ type: 'text', text: prompt }],
    from: externalInboxSource(routeId)
  }
}

// Chat refusals that leave open whether an earlier attempt was admitted (as `orca agent send`).
const OUTCOME_UNKNOWN = new Set([
  'agent_session_operation_unknown',
  'agent_session_ownership_unknown',
  'agent_session_journal_unreadable',
  'agent_session_owner_restart_failed'
])

type HostSource = {
  host: () => StructuredAgentSessionHost | null
  ensureHost?: () => Promise<void>
}

export function createExternalInboxHostPort(source: HostSource): ExternalInboxChatPort {
  const requireHost = async (): Promise<StructuredAgentSessionHost | null> => {
    if (!source.host()) {
      await source.ensureHost?.().catch(() => undefined)
    }
    return source.host()
  }
  return {
    async binding(route) {
      const host = await requireHost()
      if (!host) {
        return { kind: 'unavailable', reason: 'host_not_ready' }
      }
      const store = host.deps.store
      if (!store.getRecord(route.sessionId) && !store.getRecord(route.orcaSessionId)) {
        return { kind: 'fenced', reason: 'chat_deleted' }
      }
      const running = resolveLineageRunningSession(
        conversationRecordReader(store),
        route.orcaSessionId
      )
      if (running.kind === 'unverifiable') {
        return { kind: 'unavailable', reason: 'lineage_unverifiable' }
      }
      if (running.kind === 'other-host') {
        return { kind: 'fenced', reason: 'chat_on_other_host' }
      }
      if (running.sessionId !== route.sessionId) {
        // /clear or a replacement: the successor is another conversation.
        return { kind: 'fenced', reason: 'chat_cleared_or_replaced' }
      }
      try {
        const fence = store.requireWritableRecord(route.sessionId).lease.runtimeFence
        const cursor = await (await host.journalReads(route.sessionId)).cursor()
        return { kind: 'ok', fence, epoch: cursor.epoch }
      } catch {
        return { kind: 'unavailable', reason: 'chat_not_writable' }
      }
    },

    async readiness(sessionId): Promise<Readiness> {
      const facts = await readStructuredMailAdmitFacts(sessionId)
      if (!facts) {
        return { kind: 'waiting', reason: 'chat_unreadable' }
      }
      if (!facts.attached) {
        return { kind: 'waiting', reason: 'host_not_ready' }
      }
      if (facts.refusal !== null) {
        return { kind: 'held', reason: 'send_blocked' }
      }
      if (facts.behindPrompt) {
        return { kind: 'held', reason: 'waiting_for_person' }
      }
      if (facts.turnRunning) {
        return { kind: 'busy' }
      }
      if (facts.failedTurn !== undefined) {
        return { kind: 'held', reason: 'paused_after_failure' }
      }
      if (!facts.fenced) {
        return { kind: 'waiting', reason: 'chat_not_ready' }
      }
      const host = source.host()
      try {
        const pauses = host
          ? await (await host.conversation(sessionId)).journal.queuedMessages.pauses()
          : []
        // A person's Stop holds automatic input until they send again; Orca never lifts it here.
        if (pauses.some((pause) => pause.reason === 'stopped')) {
          return { kind: 'held', reason: 'stopped_by_person' }
        }
        if (pauses.some((pause) => pause.reason === 'failed')) {
          return { kind: 'held', reason: 'paused_after_failure' }
        }
      } catch {
        return { kind: 'waiting', reason: 'chat_unreadable' }
      }
      return { kind: 'eligible' }
    },

    async admission(sessionId, operationId) {
      const host = await requireHost()
      if (!host) {
        return 'unreadable'
      }
      const read = await host.deps.store.readCommandReceipt({ kind: 'global' }, operationId)
      if (read.verdict === 'unreadable') {
        return 'unreadable'
      }
      if (read.verdict === 'absent') {
        return 'absent'
      }
      const { receipt } = read
      if (receipt.sessionId !== sessionId || receipt.method !== 'agentSession.send') {
        return 'mismatch'
      }
      return receipt.status === 'accepted' ? 'accepted' : 'absent'
    },

    async send(target: BatchTarget) {
      const host = await requireHost()
      if (!host) {
        return { kind: 'refused', reason: 'host_not_ready' }
      }
      const outcome = await sendAgentTurn({
        kind: 'structured-session',
        host,
        sessionId: target.sessionId,
        callerKey: externalInboxCallerKey(target.routeId),
        admissionOnly: true,
        turn: {
          body: externalInboxBody(target.routeId, target.prompt),
          operationId: target.operationId,
          expectedRuntimeFence: target.fence,
          expectedEpoch: target.epoch,
          // Behind a running turn, never into it.
          delivery: 'queue'
        }
      })
      if (outcome.kind === 'refused') {
        const { code } = outcome.refusal
        if (OUTCOME_UNKNOWN.has(code)) {
          return { kind: 'unknown', reason: code }
        }
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: reads an optional details.reason the chat refusal may carry; absent reads as undefined.
        const detail = (outcome.refusal as { details?: { reason?: unknown } }).details?.reason
        if (detail === 'continuationSuperseded') {
          return { kind: 'fenced', reason: 'context_replaced' }
        }
        return { kind: 'refused', reason: code }
      }
      if (outcome.kind === 'sent' && outcome.submission?.dispatchState === 'rejected') {
        // The chat admitted it and its agent then refused it: kept as admitted, its verdict says so.
        return { kind: 'admitted', queued: false, commandFp: outcome.commandFingerprint }
      }
      return {
        kind: 'admitted',
        queued: outcome.kind === 'queued',
        commandFp: outcome.commandFingerprint
      }
    },

    async verdict(target) {
      const host = await requireHost()
      if (!host) {
        return { status: 'unproven', reason: 'unread' }
      }
      const body = externalInboxBody(target.routeId, target.prompt)
      return readAgentSendVerdict(
        host,
        {
          sessionId: target.sessionId,
          operationId: target.operationId,
          fingerprint: agentSessionSendBodyFingerprint(target.sessionId, body),
          epoch: target.epoch,
          fence: target.fence
        },
        false
      )
    },

    mintOperationId: (now) => mintAgentSessionOperationId(now),

    onChange: (listener) => onStructuredAgentSessionHostChanged(listener)
  }
}

export function defaultExternalInboxHostSource(ensureHost?: () => Promise<void>): HostSource {
  return { host: getStructuredAgentSessionHost, ...(ensureHost ? { ensureHost } : {}) }
}
