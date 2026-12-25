// Overhedge: decision cards in an agent reply, folded to one line and expanded, waiting and
// answered (picked, typed, queued, asked again, no longer open), with the panel folded into its
// chip. "Defaults" folds nothing by hand. Narrow (240, 320, 360) and wide (720, 1240) panes.
// Synthetic text only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { openSessionDecisionState } from '../../../../../shared/overhedge-decisions/decision-session'
import {
  collapseDecisions,
  setDecisionCardFold,
  type DecisionCardFold
} from './decision-collapse-store'
import {
  Chat,
  LATER,
  TWO,
  TWO_LONG,
  agentMessage,
  seedChat,
  words,
  type FixtureReply
} from './decisions-fixture-parts.test-fixture'

const SHORT: readonly FixtureReply[] = [
  { id: 'msg-a', content: TWO },
  { id: 'msg-b', content: LATER }
]
const LONG: readonly FixtureReply[] = [{ id: 'msg-long', content: TWO_LONG }]
const AGAIN: readonly FixtureReply[] = [
  { id: 'msg-first', content: LATER },
  { id: 'msg-again', content: LATER }
]

function cards(
  name: string,
  width: number,
  {
    replies = SHORT,
    answers = {},
    queued = {},
    fold
  }: {
    replies?: readonly FixtureReply[]
    answers?: Readonly<Record<string, string>>
    queued?: Readonly<Record<string, string>>
    /** Every card folded or opened by hand; absent, each card's default shows. */
    fold?: DecisionCardFold
  },
  interact?: (frame: HTMLElement) => Promise<void>
) {
  const scopeKey = `fixture-card-fold-${name}-${width}`
  const seed = seedChat(scopeKey, replies, answers, queued)
  return defineFixture({
    width,
    setup: () => {
      seed()
      const { open } = openSessionDecisionState(replies.map(agentMessage), words)
      collapseDecisions(
        scopeKey,
        open.map((decision) => decision.id)
      )
      for (const { id } of open) {
        // A choice equal to the given default is dropped, which also clears an earlier run's.
        const byDefault = fold === 'open' ? 'folded' : 'open'
        setDecisionCardFold(scopeKey, id, fold ?? byDefault, byDefault)
      }
    },
    render: () => <Chat replies={replies} scopeKey={scopeKey} />,
    interact
  })
}

const FOLDED = { fold: 'folded' } as const
export const waitingFolded240 = cards('waiting-folded', 240, FOLDED)
export const waitingFolded320 = cards('waiting-folded', 320, FOLDED)
export const waitingFolded360 = cards('waiting-folded', 360, FOLDED)
export const waitingFolded720 = cards('waiting-folded', 720, FOLDED)
export const waitingFolded1240 = cards('waiting-folded', 1240, FOLDED)

/** The first is picked, the second typed: both folded by default; the third waits, expanded. */
const DEFAULTS = {
  answers: { 'msg-a#0': 'Keep 30 days', 'msg-a#1': 'Only after the Monday standup' }
}
export const defaults240 = cards('defaults', 240, DEFAULTS)
export const defaults320 = cards('defaults', 320, DEFAULTS)
export const defaults360 = cards('defaults', 360, DEFAULTS)
export const defaults720 = cards('defaults', 720, DEFAULTS)
export const defaults1240 = cards('defaults', 1240, DEFAULTS)

/** Answered cards opened by hand. */
const OPENED = { ...DEFAULTS, fold: 'open' } as const
export const answeredOpened240 = cards('answered-opened', 240, OPENED)
export const answeredOpened720 = cards('answered-opened', 720, OPENED)

/** Long questions and answers cut to one line. */
const LONG_FOLDED = {
  replies: LONG,
  answers: { 'msg-long#1': 'Keep the old price for one more year' },
  fold: 'folded'
} as const
export const longFolded240 = cards('long-folded', 240, LONG_FOLDED)
export const longFolded1240 = cards('long-folded', 1240, LONG_FOLDED)

/** Answers waiting in a queued card. */
const QUEUED = { queued: { 'msg-a#0': 'Keep 30 days', 'msg-a#1': 'Monday' } }
export const queued320 = cards('queued', 320, QUEUED)
export const queued720 = cards('queued', 720, QUEUED)

/** The same question asked again: the earlier card folds, the newest waits expanded. */
export const askedAgain360 = cards('again', 360, { replies: AGAIN })
export const askedAgain720 = cards('again', 720, { replies: AGAIN })

/** Picking an answer folds its card and the keyboard's focus lands on the line. */
export const pickedFocus720 = cards('picked', 720, {}, async (frame) => {
  const option = frame.querySelector<HTMLElement>(
    '[data-overhedge-decision="msg-a#0"] [aria-pressed]'
  )
  option?.focus()
  option?.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
})
