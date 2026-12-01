// Overhedge: when the "Needs your decision" bar above the composer shows, and what it lists.
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { nativeChatAgentRowWords } from '../../native-chat/messages/rows/native-chat-message-row-words'
import {
  parseDecisions,
  type ParsedDecision
} from '../../../../../shared/overhedge-decisions/decision-grammar'

export type PendingDecisions = {
  messageId: string
  decisions: readonly ParsedDecision[]
}

/** The latest assistant message's decisions while they wait for the person: none while the agent
 *  is working, and none once the person sent anything after that message. Tool rows, reasoning and
 *  system asides between them don't count; an assistant message with no words is skipped. */
export function pendingDecisions(
  messages: readonly NativeChatMessage[],
  working: boolean,
  wordsOf: (message: NativeChatMessage) => string = (message) => nativeChatAgentRowWords(message)
): PendingDecisions | null {
  if (working) {
    return null
  }
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (!message) {
      continue
    }
    if (message.role === 'user') {
      return null
    }
    if (message.role !== 'assistant') {
      continue
    }
    const words = wordsOf(message)
    if (!words.trim()) {
      continue
    }
    const decisions = parseDecisions(words)
    return decisions.length > 0 ? { messageId: message.id, decisions } : null
  }
  return null
}

/** The question cut to one short line for the bar. */
export function shortDecisionQuestion(question: string, max = 90): string {
  return question.length <= max ? question : `${question.slice(0, max - 1).trimEnd()}…`
}
