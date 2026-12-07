// Overhedge: a structured chat's composer with the decision answers panel above it (the dock
// footer's one-word slot: it renders this in place of NativeChatComposer). From the composer's
// recall source it computes the chat's open decisions once, numbered across messages, and publishes
// them for the cards; its send puts the answers in front of the typed text.
import { forwardRef, useLayoutEffect, useMemo } from 'react'
import { NativeChatComposer } from '../../native-chat/composer/NativeChatComposer'
import type {
  NativeChatComposerHandle,
  NativeChatComposerProps
} from '../../native-chat/composer/native-chat-composer-types'
import { nativeChatAgentRowWords } from '../../native-chat/messages/rows/native-chat-message-row-words'
import { nativeChatAnswerSendIntent } from '../../../../../shared/native-chat/input/composer/native-chat-follow-up-behavior'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import {
  chatDecisionIds,
  openSessionDecisionState
} from '../../../../../shared/overhedge-decisions/decision-session'
import { structuredAgentSessionIdOfDraftScope } from '../../native-chat/drafts/native-chat-draft-scope'
import { showDecisionInChat } from './decision-show'
import {
  pruneSentDecisionIds,
  removeDecisionAnswer,
  setDecisionAnswer,
  useDecisionAnswers,
  useSentDecisionIds
} from './decision-answers-store'
import { publishOpenDecisions, readOpenDecisions } from './decision-session-store'
import { withDecisionAnswersSend } from './decision-answers-send'
import { useLocalDecisionCount } from '../decision-alerts/use-local-decision-count'
import {
  OverhedgeDecisionAnswersColumn,
  OverhedgeDecisionAnswersView
} from './OverhedgeDecisionAnswers'

const NO_MESSAGES: readonly NativeChatMessage[] = []
const wordsOf = (message: NativeChatMessage): string => nativeChatAgentRowWords(message)

export const OverhedgeDecisionComposer = forwardRef<
  NativeChatComposerHandle,
  NativeChatComposerProps
>(function OverhedgeDecisionComposer(props, ref) {
  const scope = props.draftScopeKey ?? null
  const messages = props.recallSource?.messages ?? NO_MESSAGES
  const sent = useSentDecisionIds(scope)
  const answers = useDecisionAnswers(scope)
  const { open, superseded } = useMemo(
    () => openSessionDecisionState(messages, wordsOf, sent),
    [messages, sent]
  )
  // The sidebar's badge follows this open chat at once (an answer leaving clears it).
  useLocalDecisionCount(scope, messages.length > 0 ? open.length : null)
  useLayoutEffect(() => {
    if (scope) {
      publishOpenDecisions(scope, open, superseded)
      pruneSentDecisionIds(scope, chatDecisionIds(messages, wordsOf))
    }
  }, [messages, open, scope, superseded])
  const transport = props.structuredTransport
  const answeringTransport = useMemo(
    () =>
      transport && scope
        ? {
            ...transport,
            send: withDecisionAnswersSend(transport.send, scope, () => readOpenDecisions(scope))
          }
        : transport,
    [scope, transport]
  )
  return (
    <>
      {scope && open.length > 0 ? (
        <OverhedgeDecisionAnswersColumn>
          <OverhedgeDecisionAnswersView
            decisions={open}
            answers={answers}
            onChange={(id, answer) => setDecisionAnswer(scope, id, answer)}
            onRemove={(id) => removeDecisionAnswer(scope, id)}
            onShow={(decision, from) => {
              void showDecisionInChat({
                from,
                decisionId: decision.id,
                messageId: decision.messageId,
                sessionId: structuredAgentSessionIdOfDraftScope(scope)
              })
            }}
            onSend={
              answeringTransport
                ? () => {
                    void answeringTransport.send('', [], {
                      ...nativeChatAnswerSendIntent(answeringTransport.sendFollowUp),
                      callerKeepsText: true
                    })
                  }
                : undefined
            }
          />
        </OverhedgeDecisionAnswersColumn>
      ) : null}
      <NativeChatComposer ref={ref} {...props} structuredTransport={answeringTransport} />
    </>
  )
})
