// Overhedge: a structured chat's composer with the decision answers panel above it (the dock
// footer's one-word slot: it renders this in place of NativeChatComposer). Three or more decisions
// fold into a button that opens the panel in a popover. The person can fold either into a chip,
// remembered per chat (decision-collapse-store). From the composer's recall source it
// computes the chat's open decisions once, numbered across messages, and publishes them for the
// cards; its send puts the answers in front of the typed text.
import { forwardRef, useLayoutEffect, useMemo } from 'react'
import { NativeChatComposer } from '../../native-chat/composer/NativeChatComposer'
import type { NativeChatComposerProps } from '../../native-chat/composer/native-chat-composer-types'
import type { NativeChatComposerHandle } from '@/store/native-chat/mounted-composers/native-chat-composer-handle'
import { nativeChatAgentRowWords } from '../../native-chat/messages/rows/native-chat-message-row-words'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import {
  chatDecisionIds,
  openSessionDecisionState
} from '../../../../../shared/overhedge-decisions/decision-session'
import { structuredAgentSessionIdOfDraftScope } from '@/store/native-chat/drafts/native-chat-draft-scope'
import { showDecisionInChat } from './decision-show'
import {
  pruneSentDecisionIds,
  removeDecisionAnswer,
  setDecisionAnswer,
  useDecisionAnswers,
  useSentDecisionIds
} from './decision-answers-store'
import { publishOpenDecisions, readOpenDecisions } from './decision-session-store'
import { sendDecisionAnswersAlone, withDecisionAnswersSend } from './decision-answers-send'
import {
  collapseDecisions,
  expandDecisions,
  unseenDecisionIds,
  useDecisionsCollapse
} from './decision-collapse-store'
import { useLocalDecisionCount } from '../decision-alerts/use-local-decision-count'
import { OverhedgeDecisionAnswersColumn } from './OverhedgeDecisionAnswers'
import { OverhedgeDecisionAnswersDock } from './OverhedgeDecisionsPopover'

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
  const collapse = useDecisionsCollapse(scope)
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
  const openIds = useMemo(() => open.map((decision) => decision.id), [open])
  const unseen = useMemo(() => unseenDecisionIds(collapse, openIds), [collapse, openIds])
  return (
    <>
      {scope && open.length > 0 ? (
        <OverhedgeDecisionAnswersColumn>
          <OverhedgeDecisionAnswersDock
            decisions={open}
            answers={answers}
            collapsed={
              collapse.collapsed ? { unseen, onExpand: () => expandDecisions(scope) } : undefined
            }
            onCollapse={() => collapseDecisions(scope, openIds)}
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
                    void sendDecisionAnswersAlone(answeringTransport.send)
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
