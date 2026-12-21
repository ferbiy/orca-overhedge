// Overhedge: `agentSession.overhedgeOpenDecisions`, read-only: the decisions a chat waits on, read
// on the chat's own host (this computer or a paired server) from its journal with the same rules
// the open chat's answers panel uses (decision-session.ts). The sidebar and the decision alerts call
// it for chats that are not open. See OVERHEDGE.md, "Decision alerts".
import { defineMethod } from '../runtime/rpc/core'
import { requireInstalledStructuredHost } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import type { AgentSessionJournalReads } from '../native-chat/agent-session-journal/journal-reads'
import { projectStructuredAgentSessionMessages } from '../../shared/agent-session/view/structured-agent-session-message-projection'
import { decisionMessageWords } from '../../shared/overhedge-decisions/decision-words'
import {
  OVERHEDGE_OPEN_DECISION_QUESTION_MAX,
  OVERHEDGE_OPEN_DECISIONS_METHOD,
  OverhedgeOpenDecisionsParams,
  type OverhedgeOpenDecisions
} from '../../shared/rpc-contract/overhedge-open-decisions-params'

export type DecisionReads = Pick<
  AgentSessionJournalReads,
  'cursor' | 'pendingSubmissions' | 'continuationContext'
>

/** The newest answer per chat and the journal state it was read at: a chat that has not moved
 *  since is answered without reading its journal again. */
const CACHE_MAX = 500
const cache = new Map<string, { key: string; value: OverhedgeOpenDecisions }>()

export function resetOpenDecisionsCacheForTests(): void {
  cache.clear()
}

function shortQuestion(question: string): string {
  const flat = question.replace(/\s+/g, ' ').trim()
  return flat.length > OVERHEDGE_OPEN_DECISION_QUESTION_MAX
    ? `${flat.slice(0, OVERHEDGE_OPEN_DECISION_QUESTION_MAX - 3).trimEnd()}...`
    : flat
}

export async function readOpenDecisions(
  reads: DecisionReads,
  sessionId: string
): Promise<OverhedgeOpenDecisions> {
  const cursor = await reads.cursor()
  const pending = await reads.pendingSubmissions()
  const key = [
    `${cursor.epoch}:${cursor.sequence}`,
    ...pending.map((submission) => `${submission.clientMessageId}=${submission.dispatchState}`)
  ].join('|')
  const cached = cache.get(sessionId)
  if (cached?.key === key) {
    return cached.value
  }
  const context = await reads.continuationContext()
  const messages = projectStructuredAgentSessionMessages(context.items, [], context.submissions)
  // Lazy: the decision grammar pulls remark, which must stay out of the agent-session RPCs' static
  // graph (it would land in the zod-isolated workers' shared chunk and break its budget).
  const { openSessionDecisions } = await import('../../shared/overhedge-decisions/decision-session')
  const value: OverhedgeOpenDecisions = {
    sessionId,
    open: openSessionDecisions(messages, decisionMessageWords).map((decision) => ({
      id: decision.id,
      messageId: decision.messageId,
      question: shortQuestion(decision.question)
    }))
  }
  cache.delete(sessionId)
  cache.set(sessionId, { key, value })
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) {
      cache.delete(oldest)
    }
  }
  return value
}

export async function openDecisionsOnHost(
  host: {
    deps: { store: Pick<StructuredAgentSessionHost['deps']['store'], 'getRecord'> }
    journalReads: (sessionId: string) => Promise<DecisionReads>
  },
  sessionId: string
): Promise<OverhedgeOpenDecisions> {
  // A chat this host does not keep has nothing waiting here.
  if (!host.deps.store.getRecord(sessionId)) {
    return { sessionId, open: [] }
  }
  return readOpenDecisions(await host.journalReads(sessionId), sessionId)
}

export const OPEN_DECISIONS_METHODS = [
  defineMethod({
    name: OVERHEDGE_OPEN_DECISIONS_METHOD,
    permission: 'workspace',
    share: 'not-shared',
    params: OverhedgeOpenDecisionsParams,
    handler: async (params, ctx): Promise<OverhedgeOpenDecisions> =>
      openDecisionsOnHost(
        await requireInstalledStructuredHost(ctx, params.sessionId, true),
        params.sessionId
      )
  })
]
