// Overhedge: the few facts a teammate may see of an orchestrator's chat, read from its messages:
// its open decisions (question text only), its last summary line and what it published as
// scheduled. Never a transcript: everything else of the chat stays on the server. See OVERHEDGE.md,
// "Team orchestrators".
import type { NativeChatMessage } from '../native-chat/native-chat-types'
import { openSessionDecisions } from '../overhedge-decisions/decision-session'
import { TEAM_LIMITS } from './team-contract'
import { teamSafeLine } from './team-safe-line'

export { teamSafeLine }

export type TeamChatMessageFacts = {
  openDecisions: string[]
  summaryLine: string | null
  scheduled: string[]
}

const SCHEDULED_MARKER = /^\[!scheduled\]\s*$/i

/** Lines of top-level `> ` quotes, split into blocks. */
function quoteBlocks(markdown: string): string[][] {
  const blocks: string[][] = []
  let current: string[] | null = null
  let fenced = false
  for (const raw of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fenced = !fenced
    }
    const quoted = !fenced && /^>\s?/.test(raw)
    if (quoted) {
      current ??= []
      current.push(raw.replace(/^>\s?/, ''))
    } else if (current) {
      blocks.push(current)
      current = null
    }
  }
  if (current) {
    blocks.push(current)
  }
  return blocks
}

/** The items of every `[!SCHEDULED]` block in one message; [] for a block that says none; null
 *  when the message has no such block. */
export function readScheduledBlocks(markdown: string): string[] | null {
  let found = false
  const items: string[] = []
  for (const block of quoteBlocks(markdown)) {
    if (!SCHEDULED_MARKER.test(block[0]?.trim() ?? '')) {
      continue
    }
    found = true
    for (const line of block.slice(1)) {
      const item = line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').trim()
      if (item && item.toLowerCase() !== 'none') {
        items.push(teamSafeLine(item))
      }
    }
  }
  return found ? items.slice(0, TEAM_LIMITS.maxScheduled) : null
}

/** The last plain line of a message: no quotes, code, tables, headings markers or list bullets. */
export function lastSummaryLine(markdown: string): string | null {
  let fenced = false
  let last: string | null = null
  for (const raw of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fenced = !fenced
      continue
    }
    if (fenced || /^\s*(>|\|)/.test(raw)) {
      continue
    }
    const line = raw
      .replace(/^\s*#{1,6}\s+/, '')
      .replace(/^\s*(?:[-*+]|\d+\.)\s+/, '')
      .replace(/[*_`]+/g, '')
      .trim()
    if (line) {
      last = line
    }
  }
  return last ? teamSafeLine(last) : null
}

export function teamChatMessageFacts(
  messages: readonly NativeChatMessage[],
  wordsOf: (message: NativeChatMessage) => string
): TeamChatMessageFacts {
  const openDecisions = openSessionDecisions(messages, wordsOf)
    .slice(-TEAM_LIMITS.maxDecisions)
    .map((decision) => teamSafeLine(decision.question, 300))
  let summaryLine: string | null = null
  let scheduled: string[] | null = null
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (!message || message.role !== 'assistant') {
      continue
    }
    const words = wordsOf(message)
    summaryLine ??= lastSummaryLine(words)
    scheduled ??= readScheduledBlocks(words)
    if (summaryLine !== null && scheduled !== null) {
      break
    }
  }
  return { openDecisions, summaryLine, scheduled: scheduled ?? [] }
}
