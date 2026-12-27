// Overhedge: the team status and thread ports onto this host's native chats and orchestration
// database. Reads only; the chat's facts are cached per journal cursor, as the open-decisions read
// is. See OVERHEDGE.md, "Team orchestrators".
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { projectStructuredAgentSessionMessages } from '../../../shared/agent-session/view/structured-agent-session-message-projection'
import { decisionMessageWords } from '../../../shared/overhedge-decisions/decision-words'
import { teamChatMessageFacts } from '../../../shared/overhedge-team/team-chat-facts'
import type { NativeChatMessage } from '../../../shared/native-chat/native-chat-types'
import {
  isObject,
  orchestrationDbOf
} from '../../claude-accounts/chat-pins/claude-chat-account-orchestration'
import type { TeamChatFacts, TeamRunWork, TeamStatusPorts } from './team-status'
import type { TeamReplyPort } from './team-messages'

const CACHE_MAX = 200
const cache = new Map<string, { key: string; facts: Omit<TeamChatFacts, 'turnRunning'> }>()

export function resetTeamHostCacheForTests(): void {
  cache.clear()
}

function textOf(message: NativeChatMessage): string {
  return decisionMessageWords(message)
}

async function chatFacts(sessionId: string): Promise<TeamChatFacts | null> {
  const host = getStructuredAgentSessionHost()
  if (!host || !host.deps.store.getRecord(sessionId)) {
    return null
  }
  const reads = await host.journalReads(sessionId)
  const turnRunning = (await reads.runningTurn({ root: true }).catch(() => null)) !== null
  const cursor = await reads.cursor()
  const key = `${cursor.epoch}:${cursor.sequence}`
  const cached = cache.get(sessionId)
  if (cached?.key === key) {
    return { ...cached.facts, turnRunning }
  }
  const lastActivityAt = await reads.lastActivityAt().catch(() => 0)
  const context = await reads.continuationContext()
  const messages = projectStructuredAgentSessionMessages(context.items, [], context.submissions)
  // Lazy: the decision grammar's markdown parser stays out of the startup and worker chunks.
  const { openSessionDecisions } =
    await import('../../../shared/overhedge-decisions/decision-session')
  const facts = {
    lastActivityAt: lastActivityAt > 0 ? lastActivityAt : null,
    ...teamChatMessageFacts(messages, textOf, openSessionDecisions)
  }
  cache.delete(sessionId)
  cache.set(sessionId, { key, facts })
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) {
      cache.delete(oldest)
    }
  }
  return { ...facts, turnRunning }
}

function numberOf(value: unknown): number {
  return typeof value === 'number' ? value : Number(value ?? 0) || 0
}

/** The newest run this chat coordinates, while any of its tasks is still open. */
export function readRunWork(orchestrationDb: unknown, orcaSessionId: string): TeamRunWork | null {
  const db = orchestrationDbOf(orchestrationDb)
  if (!db) {
    return null
  }
  try {
    const run = db.db
      .prepare(
        'SELECT id, objective FROM runs WHERE coordinator_orca_session_id = ? AND legacy = 0 ORDER BY updated_at DESC LIMIT 1'
      )
      .all(orcaSessionId)[0]
    if (!isObject(run) || typeof run.id !== 'string' || typeof run.objective !== 'string') {
      return null
    }
    const counts = new Map<string, number>()
    for (const row of db.db
      .prepare('SELECT status, COUNT(*) AS n FROM tasks WHERE run_id = ? GROUP BY status')
      .all(run.id)) {
      if (isObject(row) && typeof row.status === 'string') {
        counts.set(row.status, numberOf(row.n))
      }
    }
    const total = [...counts.values()].reduce((sum, n) => sum + n, 0)
    const done = (counts.get('completed') ?? 0) + (counts.get('failed') ?? 0)
    if (total === 0 || done === total) {
      return null
    }
    return { objective: run.objective, done, total, running: counts.get('dispatched') ?? 0 }
  } catch {
    // Older or missing schema: no run to show.
    return null
  }
}

async function replyOf(target: {
  sessionId: string
  operationId: string
  batchId: string
}): Promise<{ text: string; at: number | null } | null> {
  const host = getStructuredAgentSessionHost()
  if (!host || !host.deps.store.getRecord(target.sessionId)) {
    return null
  }
  const window = await (
    await host.journalReads(target.sessionId)
  ).operationWindow({ operationIds: [target.operationId], withoutToolOutput: true })
  const messages = projectStructuredAgentSessionMessages(
    window.snapshot.items,
    [],
    window.snapshot.submissions
  )
  const start = messages.findIndex(
    (message) =>
      message.role === 'user' &&
      message.blocks.some((block) => block.type === 'text' && block.text.includes(target.batchId))
  )
  if (start === -1) {
    return null
  }
  let reply: NativeChatMessage | null = null
  for (const message of messages.slice(start + 1)) {
    if (message.role === 'user') {
      break
    }
    if (message.role === 'assistant' && textOf(message).trim()) {
      reply = message
    }
  }
  return reply ? { text: textOf(reply).trim(), at: reply.timestamp } : null
}

export function teamHostPorts(runtime: {
  getOrchestrationDb(): unknown
}): TeamStatusPorts & TeamReplyPort {
  return {
    chatFacts,
    runWork: (orcaSessionId) => {
      let db: unknown = null
      try {
        db = runtime.getOrchestrationDb()
      } catch {
        return null
      }
      return readRunWork(db, orcaSessionId)
    },
    replyOf
  }
}
