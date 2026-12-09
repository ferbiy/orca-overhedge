// Overhedge: decision cards in agent replies and the answers panel above a stand-in composer, with
// synthetic text, at a narrow (320), a mid (720) and a wide (1240) pane. Each fixture has its own
// chat scope, so their answers never mix.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  Chat,
  LATER,
  LONG,
  NO_OPTIONS,
  PLAIN,
  TWO,
  seedChat,
  type FixtureReply
} from './decisions-fixture-parts.test-fixture'

const A: FixtureReply = { id: 'msg-a', content: TWO }
const B: FixtureReply = { id: 'msg-b', content: LATER }

function chat(
  name: string,
  width: number,
  replies: readonly FixtureReply[],
  answers: Readonly<Record<string, string>> = {},
  queued: Readonly<Record<string, string>> = {}
) {
  const scopeKey = `fixture-decisions-${name}-${width}`
  return defineFixture({
    width,
    setup: seedChat(scopeKey, replies, answers, queued),
    render: () => <Chat replies={replies} scopeKey={scopeKey} />
  })
}

// The founder's case: message A asks 1 and 2, message B asks its own first question. Numbering runs
// across messages (1, 2, 3) and all three answers stay distinct.
const ACROSS = [A, B]
const ACROSS_ANSWERS = { 'msg-a#0': 'Keep 30 days', 'msg-a#1': 'Monday', 'msg-b#0': 'Publish now' }
export const acrossMessages320 = chat('across', 320, ACROSS, ACROSS_ANSWERS)
export const acrossMessages720 = chat('across', 720, ACROSS, ACROSS_ANSWERS)
export const acrossMessages1240 = chat('across', 1240, ACROSS, ACROSS_ANSWERS)

/** Nothing answered yet: every row waits, "Send answers" is not offered. */
export const panelEmpty320 = chat('empty', 320, ACROSS)
export const panelEmpty720 = chat('empty', 720, ACROSS)
export const panelEmpty1240 = chat('empty', 1240, ACROSS)

/** One of three answered from a chip; the others wait. */
const PARTLY = { 'msg-a#0': 'Drop now' }
export const panelPartly320 = chat('partly', 320, ACROSS, PARTLY)
export const panelPartly720 = chat('partly', 720, ACROSS, PARTLY)
export const panelPartly1240 = chat('partly', 1240, ACROSS, PARTLY)

/** An answer typed in the panel ("Other…"): no chip is picked on its card, "Other…" is. */
const EDITED = {
  'msg-a#0': 'Keep it, but archive it to cold storage first',
  'msg-a#1': 'Tonight'
}
export const panelEdited320 = chat('edited', 320, ACROSS, EDITED)
export const panelEdited720 = chat('edited', 720, ACROSS, EDITED)
export const panelEdited1240 = chat('edited', 1240, ACROSS, EDITED)

/** A long question and long answers: the card wraps, the panel row shortens the question. */
const LONG_REPLY: FixtureReply = { id: 'msg-long', content: LONG }
const LONG_ANSWER = { 'msg-long#0': 'Shift it two hours later' }
export const longQuestion320 = chat('long', 320, [LONG_REPLY], LONG_ANSWER)
export const longQuestion720 = chat('long', 720, [LONG_REPLY], LONG_ANSWER)
export const longQuestion1240 = chat('long', 1240, [LONG_REPLY], LONG_ANSWER)

/** "Send answers" while the agent works: message A's two answers wait in a queued card, so their
 *  cards are read-only with the answer and "Answer queued"; message B's decision is still open. */
const QUEUED = { 'msg-a#0': 'Keep 30 days', 'msg-a#1': 'Only after the Monday standup' }
export const queuedAnswers320 = chat('queued', 320, ACROSS, {}, QUEUED)
export const queuedAnswers720 = chat('queued', 720, ACROSS, {}, QUEUED)
export const queuedAnswers1240 = chat('queued', 1240, ACROSS, {}, QUEUED)

/** A decision with no suggested answers: only "Answer…". */
export const noOptions = chat('none', 720, [{ id: 'msg-none', content: NO_OPTIONS }])

/** A reply without decisions draws as before, and no panel shows. */
export const plainMessage = chat('plain', 720, [{ id: 'msg-plain', content: PLAIN }])
