// Overhedge: decision cards in an agent reply and the "Needs your decision" bar above a stand-in
// composer, with synthetic text. Each fixture writes its own draft scope.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { Chat, LONG, NO_OPTIONS, PLAIN, TWO, seed } from './decisions-fixture-parts.test-fixture'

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
