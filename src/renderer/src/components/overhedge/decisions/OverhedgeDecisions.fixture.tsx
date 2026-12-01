// Overhedge: decision cards in an agent reply and the "Needs your decision" bar above a stand-in
// composer, with synthetic text. Each fixture writes its own draft scope.
import { useMemo } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NativeChatMarkdown } from '../../native-chat/markdown/NativeChatMarkdown'
import { writeNativeChatDraftCache } from '../../native-chat/drafts/native-chat-draft-views'
import { parseDecisions } from '../../../../../shared/overhedge-decisions/decision-grammar'
import { DecisionMessageScopeContext, type DecisionMessageScope } from './decision-message-context'
import { OverhedgeDecisionBarView } from './OverhedgeDecisionBar'
import { answeredDecisionNumbers } from './decision-draft'
import { useDecisionDraft } from './use-decision-draft'

const TWO = [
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

const NO_OPTIONS = [
  'The service is ready to deploy.',
  '',
  '> [!DECISION]',
  '> What should the new service be called in the dashboard?',
  '',
  'Anything works; I will use it in the runbook too.'
].join('\n')

const LONG = [
  'One thing before I continue:',
  '',
  '> [!DECISION]',
  '> The nightly export job now overlaps with the backup window on the primary database, which slows both down by roughly forty percent; should I move the export to the read replica, shift it two hours later, or leave the schedule alone and accept the slowdown for now?',
  '> - Move the export to the read replica (needs a new connection secret and a firewall rule)',
  '> - Shift it two hours later',
  '> - Leave it'
].join('\n')

const PLAIN = [
  'Here is what changed:',
  '',
  '- The parser accepts empty lines',
  '- Tests cover the new branch',
  '',
  '> Note from the docs: quotes stay quotes.',
  '',
  'Should I open the pull request now?'
].join('\n')

function Reply({ content, scopeKey }: { content: string; scopeKey: string }): React.JSX.Element {
  const scope = useMemo<DecisionMessageScope>(
    () => ({ messageId: scopeKey, decisions: parseDecisions(content), draftScopeKey: scopeKey }),
    [content, scopeKey]
  )
  return (
    <DecisionMessageScopeContext.Provider value={scope}>
      <div className="max-w-full text-sm leading-relaxed text-chat-foreground">
        <NativeChatMarkdown
          rowKey={scopeKey}
          content={content}
          variant="document"
          className="text-sm"
        />
      </div>
    </DecisionMessageScopeContext.Provider>
  )
}

/** A stand-in for the composer: shows the draft the chips wrote. */
function DraftBox({ scopeKey }: { scopeKey: string }): React.JSX.Element {
  const draft = useDecisionDraft(scopeKey)
  return (
    <div className="min-h-14 whitespace-pre-wrap rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground">
      {draft || <span className="text-muted-foreground">Message Claude…</span>}
    </div>
  )
}

function Bar({ content, scopeKey }: { content: string; scopeKey: string }): React.JSX.Element {
  const draft = useDecisionDraft(scopeKey)
  const decisions = useMemo(() => parseDecisions(content), [content])
  return (
    <OverhedgeDecisionBarView
      decisions={decisions}
      answered={answeredDecisionNumbers(draft)}
      onShow={() => {}}
    />
  )
}

function Chat({
  content,
  scopeKey,
  bar = true
}: {
  content: string
  scopeKey: string
  bar?: boolean
}): React.JSX.Element {
  return (
    <div className="native-chat-appearance flex flex-col gap-4 bg-background p-4">
      <Reply content={content} scopeKey={scopeKey} />
      <div className="flex flex-col">
        {bar ? <Bar content={content} scopeKey={scopeKey} /> : null}
        <DraftBox scopeKey={scopeKey} />
      </div>
    </div>
  )
}

const seed = (scopeKey: string, draft: string) => () => writeNativeChatDraftCache(scopeKey, draft)

/** Two decisions, nothing answered yet: the bar lists both. */
export const twoDecisions = defineFixture({
  width: 560,
  setup: seed('fixture-decisions-two', ''),
  render: () => <Chat content={TWO} scopeKey="fixture-decisions-two" />
})

/** One chip picked: its line in the draft, the chip pressed, the bar's first row checked. */
export const oneAnswered = defineFixture({
  width: 560,
  setup: seed('fixture-decisions-one', 'Thanks!\n1. Keep 30 days'),
  render: () => <Chat content={TWO} scopeKey="fixture-decisions-one" />
})

/** Both answered (the second with the person's own words through "Other…"). */
export const twoAnswered = defineFixture({
  width: 560,
  setup: seed('fixture-decisions-both', '1. Drop now\n2. Tonight, but announce it at 6 pm'),
  render: () => <Chat content={TWO} scopeKey="fixture-decisions-both" />
})

/** A decision with no suggested answers: only "Answer…". */
export const noOptions = defineFixture({
  width: 560,
  setup: seed('fixture-decisions-none', ''),
  render: () => <Chat content={NO_OPTIONS} scopeKey="fixture-decisions-none" />
})

/** A long question and long answers wrap inside the card. */
export const longQuestion = defineFixture({
  width: 560,
  setup: seed('fixture-decisions-long', ''),
  render: () => <Chat content={LONG} scopeKey="fixture-decisions-long" />
})

/** A narrow pane: chips wrap, the bar's questions shorten to one line. */
export const narrowPane = defineFixture({
  width: 320,
  setup: seed('fixture-decisions-narrow', '1. Drop now'),
  render: () => <Chat content={TWO} scopeKey="fixture-decisions-narrow" />
})

/** A reply without decisions draws as before (list, quote, question), and no bar. */
export const plainMessage = defineFixture({
  width: 560,
  setup: seed('fixture-decisions-plain', ''),
  render: () => <Chat content={PLAIN} scopeKey="fixture-decisions-plain" bar={false} />
})
