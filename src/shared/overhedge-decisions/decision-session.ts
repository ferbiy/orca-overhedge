// Overhedge: the decisions waiting for the person across a whole chat, numbered 1, 2, 3... in
// message order, and the reply that carries their answers.
//
// - Open decisions are every `[!DECISION]` block in the agent's messages since the person's last
//   delivered message (upstream's async-question rule: a delivered human turn resets the list).
// - A decision already quoted by a message of the person's that is still on its way (queued or
//   pending) is not open: its answer is sent.
// - Each decision has a stable id, `<messageId>#<index in its message>`. Answers are keyed by it,
//   never by the shown number, so a later message's "1" cannot overwrite an earlier one's.
// - The answers go out in upstream's async-answer form (`> question`, blank line, answer), so its
//   queued-answer check (quotedByQueuedAnswer) recognises them.
import type { NativeChatMessage } from '../native-chat/native-chat-types'
import {
  askAnswerQuote,
  isDeliveredNativeChatUserMessage,
  isPendingNativeChatUserMessage,
  quotedByQueuedAnswer
} from '../native-chat/input/questions/native-chat-ask-answer'
import type { AskQuestion } from '../native-chat/input/questions/native-chat-ask-types'
import { parseDecisions } from './decision-grammar'

export type SessionDecision = {
  /** Stable: `<messageId>#<index>`. */
  id: string
  messageId: string
  /** 0-based position among the decisions of its message. */
  index: number
  /** 1-based, across every open decision of the chat. */
  number: number
  question: string
  options: string[]
}

export function decisionId(messageId: string, index: number): string {
  return `${messageId}#${index}`
}

function asAskQuestion(question: string): AskQuestion {
  return { question, options: [], multiSelect: false }
}

function messageText(message: NativeChatMessage): string {
  return message.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('\n')
}

type TailDecision = Omit<SessionDecision, 'number'>

/** Every decision in the agent's messages since the person's last delivered message, plus the
 *  texts of the person's messages still on their way. */
function chatTail(
  messages: readonly NativeChatMessage[],
  wordsOf: (message: NativeChatMessage) => string
): { decisions: TailDecision[]; onTheirWay: string[] } {
  let start = 0
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message && isDeliveredNativeChatUserMessage(message)) {
      start = index + 1
      break
    }
  }
  const tail = messages.slice(start)
  const decisions: TailDecision[] = []
  for (const message of tail) {
    if (message.role !== 'assistant') {
      continue
    }
    for (const [index, decision] of parseDecisions(wordsOf(message)).entries()) {
      decisions.push({
        id: decisionId(message.id, index),
        messageId: message.id,
        index,
        question: decision.question,
        options: decision.options
      })
    }
  }
  return { decisions, onTheirWay: tail.filter(isPendingNativeChatUserMessage).map(messageText) }
}

/** The ids of every decision since the person's last delivered message, answered or not. */
export function chatDecisionIds(
  messages: readonly NativeChatMessage[],
  wordsOf: (message: NativeChatMessage) => string
): ReadonlySet<string> {
  return new Set(chatTail(messages, wordsOf).decisions.map((decision) => decision.id))
}

/** The same question asked again: exact text after trimming, collapsing spaces and lowercasing. */
export function sameDecisionQuestion(question: string): string {
  return question.replace(/\s+/g, ' ').trim().toLowerCase()
}

export type OpenDecisionsState = {
  open: SessionDecision[]
  /** Open decisions the agent asked again later, word for word: old id -> the newer id. */
  superseded: ReadonlyMap<string, string>
}

/** The chat's open decisions, oldest first, numbered across messages. `wordsOf` reads an agent
 *  message's text as its row draws it; `sent` are decisions whose answers already left in a message
 *  the transcript does not show yet. A question asked again keeps only its newest ask. */
export function openSessionDecisionState(
  messages: readonly NativeChatMessage[],
  wordsOf: (message: NativeChatMessage) => string,
  sent: ReadonlySet<string> = new Set()
): OpenDecisionsState {
  const { decisions, onTheirWay } = chatTail(messages, wordsOf)
  const waiting = decisions.filter(
    (decision) =>
      !sent.has(decision.id) &&
      !quotedByQueuedAnswer(asAskQuestion(decision.question), onTheirWay)
  )
  const newest = new Map<string, TailDecision>()
  for (const decision of waiting) {
    newest.set(sameDecisionQuestion(decision.question), decision)
  }
  const superseded = new Map<string, string>()
  const open: SessionDecision[] = []
  for (const decision of waiting) {
    const latest = newest.get(sameDecisionQuestion(decision.question))
    if (latest && latest.id !== decision.id) {
      superseded.set(decision.id, latest.id)
      continue
    }
    open.push({ ...decision, number: open.length + 1 })
  }
  return { open, superseded }
}

export function openSessionDecisions(
  messages: readonly NativeChatMessage[],
  wordsOf: (message: NativeChatMessage) => string,
  sent: ReadonlySet<string> = new Set()
): SessionDecision[] {
  return openSessionDecisionState(messages, wordsOf, sent).open
}

/** The answers as the agent reads them: each answered question quoted, its answer under it. */
export function decisionAnswersBlock(
  decisions: readonly SessionDecision[],
  answers: ReadonlyMap<string, string>
): string {
  return decisions
    .flatMap((decision) => {
      const answer = answers.get(decision.id)?.replace(/\s+/g, ' ').trim()
      return answer ? [`${askAnswerQuote(asAskQuestion(decision.question))}${answer}`] : []
    })
    .join('\n\n')
}

/** The message the person sends: the answers first, then what they typed. */
export function withDecisionAnswers(text: string, block: string): string {
  if (!block) {
    return text
  }
  return text.trim() ? `${block}\n\n${text}` : block
}

/** How many open decisions have an answer. */
export function answeredCount(
  decisions: readonly SessionDecision[],
  answers: ReadonlyMap<string, string>
): number {
  return decisions.filter((decision) => answers.get(decision.id)?.trim()).length
}
