// Overhedge: shared pieces of the decision fixtures: synthetic agent replies, the chat's open
// decisions published as the composer publishes them, seeded answers, the real answers panel in the
// composer's column, and a stand-in composer box inside a copy of the composer's own wrappers.
import { useMemo } from 'react'
import { NativeChatMarkdown } from '../../native-chat/markdown/NativeChatMarkdown'
import { NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS } from '../../native-chat/appearance/native-chat-appearance-style'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { parseDecisions } from '../../../../../shared/overhedge-decisions/decision-grammar'
import { openSessionDecisionState } from '../../../../../shared/overhedge-decisions/decision-session'
import { DecisionMessageScopeContext, type DecisionMessageScope } from './decision-message-context'
import { publishOpenDecisions, useOpenDecisions } from './decision-session-store'
import { showDecisionInChat } from './decision-show'
import {
  clearDecisionAnswers,
  markDecisionAnswersSent,
  removeDecisionAnswer,
  setDecisionAnswer,
  useDecisionAnswers
} from './decision-answers-store'
import {
  OverhedgeDecisionAnswersColumn,
  OverhedgeDecisionAnswersView
} from './OverhedgeDecisionAnswers'

export const TWO = [
  'I finished the migration script. Tests pass on staging, and the `users` table copied in 4 min.',
  '',
  '> [!DECISION]',
  '> Drop the old `users_old` table now, or keep it for 30 days?',
  '> - Drop now',
  '> - Keep 30 days',
  '',
  '> [!DECISION]',
  '> Switch production to the new sign-in provider tonight, or wait until Monday?',
  '> - Tonight',
  '> - Monday',
  '> - Only for staff first',
  '',
  "Meanwhile I'll update the docs."
].join('\n')

/** A later message asking its own first question: the case that used to overwrite answer 1. */
export const LATER = [
  'The export job finished too.',
  '',
  '> [!DECISION]',
  '> Publish the new report to the team channel now?',
  '> - Publish now',
  '> - Wait for review'
].join('\n')

export const NO_OPTIONS = [
  'The service is ready to deploy.',
  '',
  '> [!DECISION]',
  '> What should the new service be called in the dashboard?',
  '',
  'Anything works; I will use it in the runbook too.'
].join('\n')

export const LONG = [
  'One thing before I continue:',
  '',
  '> [!DECISION]',
  '> The nightly export job now overlaps with the backup window on the primary database, which slows both down by roughly forty percent; should I move the export to the read replica, shift it two hours later, or leave the schedule alone and accept the slowdown for now?',
  '> - Move the export to the read replica (needs a new connection secret and a firewall rule)',
  '> - Shift it two hours later',
  '> - Leave it'
].join('\n')

export const PLAIN = [
  'Here is what changed:',
  '',
  '- The parser accepts empty lines',
  '- Tests cover the new branch',
  '',
  '> Note from the docs: quotes stay quotes.',
  '',
  'Should I open the pull request now?'
].join('\n')

export type FixtureReply = { id: string; content: string }

function agentMessage(reply: FixtureReply): NativeChatMessage {
  return {
    id: reply.id,
    role: 'assistant',
    blocks: [{ type: 'text', text: reply.content }],
    timestamp: null,
    source: 'transcript'
  }
}

const words = (message: NativeChatMessage): string =>
  message.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('\n')

/** Fixture setup: publishes the chat's open decisions and seeds answers by decision id; `queued`
 *  answers left in a queued card ("Send answers" while the agent works). */
export function seedChat(
  scopeKey: string,
  replies: readonly FixtureReply[],
  answers: Readonly<Record<string, string>> = {},
  queued: Readonly<Record<string, string>> = {}
): () => void {
  return () => {
    clearDecisionAnswers(scopeKey)
    markDecisionAnswersSent(scopeKey, new Map(Object.entries(queued)), true)
    const sent = new Set(Object.keys(queued))
    const state = openSessionDecisionState(replies.map(agentMessage), words, sent)
    publishOpenDecisions(scopeKey, state.open, state.superseded)
    for (const [id, answer] of Object.entries(answers)) {
      setDecisionAnswer(scopeKey, id, answer)
    }
  }
}

export function Reply({
  reply,
  scopeKey
}: {
  reply: FixtureReply
  scopeKey: string
}): React.JSX.Element {
  const scope = useMemo<DecisionMessageScope>(
    () => ({
      messageId: reply.id,
      decisions: parseDecisions(reply.content),
      draftScopeKey: scopeKey
    }),
    [reply, scopeKey]
  )
  return (
    <DecisionMessageScopeContext.Provider value={scope}>
      <div className="max-w-full text-sm leading-relaxed text-chat-foreground">
        <NativeChatMarkdown
          rowKey={reply.id}
          content={reply.content}
          variant="document"
          className="text-sm"
        />
      </div>
    </DecisionMessageScopeContext.Provider>
  )
}

/** The real panel, wired to the stores as the composer wires it (sending is a no-op here). */
export function Panel({ scopeKey }: { scopeKey: string }): React.JSX.Element | null {
  const open = useOpenDecisions(scopeKey)
  const answers = useDecisionAnswers(scopeKey)
  if (open.length === 0) {
    return null
  }
  return (
    <OverhedgeDecisionAnswersColumn>
      <OverhedgeDecisionAnswersView
        decisions={open}
        answers={answers}
        onChange={(id, answer) => setDecisionAnswer(scopeKey, id, answer)}
        onRemove={(id) => removeDecisionAnswer(scopeKey, id)}
        onSend={() => {}}
        onShow={(decision, from) => {
          void showDecisionInChat({
            from,
            decisionId: decision.id,
            messageId: decision.messageId,
            sessionId: null
          })
        }}
      />
    </OverhedgeDecisionAnswersColumn>
  )
}

/** A stand-in composer box inside a copy of NativeChatComposerField's docked wrappers. */
export function ComposerStandIn(): React.JSX.Element {
  return (
    <div data-composer-field="" className="@container/composer-field shrink-0 bg-chat-pane">
      <div className="native-chat-composer-gutter pt-2 pb-4">
        <div className="relative mx-auto w-full max-w-(--chat-content-max-width)">
          <div className="min-h-14 rounded-xl border border-input bg-background px-3 py-2 text-sm text-muted-foreground">
            Message Claude…
          </div>
        </div>
      </div>
    </div>
  )
}

/** A chat pane's lower part: the replies in the transcript column, the panel, the composer. */
export function Chat({
  replies,
  scopeKey,
  className
}: {
  replies: readonly FixtureReply[]
  scopeKey: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={className ?? 'native-chat-appearance flex flex-col bg-chat-pane'}>
      <div className="px-3 pt-4 pb-2 sm:px-4">
        <div className={NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS}>
          {replies.map((reply) => (
            <Reply key={reply.id} reply={reply} scopeKey={scopeKey} />
          ))}
        </div>
      </div>
      <Panel scopeKey={scopeKey} />
      <ComposerStandIn />
    </div>
  )
}
