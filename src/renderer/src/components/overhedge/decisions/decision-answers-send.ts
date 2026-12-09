// Overhedge: puts the chat's decision answers in front of the next message the person sends, and
// drops them once the host admitted that message (sent or queued; a queued one keeps its answers
// shown as queued on the cards until it is delivered). A slash command goes as typed.
import type { NativeChatStructuredComposerTransport } from '../../native-chat/composer/submit/native-chat-structured-composer-transport'
import {
  decisionAnswersBlock,
  withDecisionAnswers,
  type SessionDecision
} from '../../../../../shared/overhedge-decisions/decision-session'
import { markDecisionAnswersSent, readDecisionAnswers } from './decision-answers-store'

type Send = NativeChatStructuredComposerTransport['send']

export function withDecisionAnswersSend(
  send: Send,
  scope: string,
  readOpen: () => readonly SessionDecision[]
): Send {
  return (text, attachments, request) => {
    const open = readOpen()
    const answers = readDecisionAnswers(scope)
    const block = text.trimStart().startsWith('/') ? '' : decisionAnswersBlock(open, answers)
    if (!block) {
      return send(text, attachments, request)
    }
    const answered = new Map(
      open.flatMap((decision) => {
        const answer = answers.get(decision.id)?.trim()
        return answer ? [[decision.id, answer] as const] : []
      })
    )
    const admission = send(withDecisionAnswers(text, block), attachments, request)
    const settle = (admitted: boolean | 'queued'): void => {
      if (admitted !== false) {
        markDecisionAnswersSent(scope, answered, admitted === 'queued')
      }
    }
    if (admission instanceof Promise) {
      void admission.then(settle, () => {})
    } else {
      settle(admission)
    }
    return admission
  }
}

/** "Send answers": the answers alone, as the composer's plain send (Enter) sends a message. A busy
 *  chat that queues follow-ups holds it as a queued card until the turn ends; it never takes the
 *  alternate (steer, which may interrupt the turn). */
export function sendDecisionAnswersAlone(send: Send): ReturnType<Send> {
  return send('', [], { callerKeepsText: true })
}
