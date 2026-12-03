// Overhedge: puts the chat's decision answers in front of the next message the person sends, and
// drops them once the host admitted that message (sent or queued). A slash command goes as typed.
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
    const answered = open
      .filter((decision) => answers.get(decision.id)?.trim())
      .map((decision) => decision.id)
    const admission = send(withDecisionAnswers(text, block), attachments, request)
    const settle = (admitted: boolean | 'queued'): void => {
      if (admitted !== false) {
        markDecisionAnswersSent(scope, answered)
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
