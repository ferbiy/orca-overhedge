// Overhedge: the decisions panel folded into its chip ("3 decisions ^") above a stand-in composer,
// next to the real worker chip ("1 running ^") at the transcript's end: expanded, folded, folded
// with a decision that arrived after folding (warning tone, "1 new"), and the pulse as it arrives.
// Narrow (240, 320, 360) and wide (720, 1240) panes. Synthetic text only.
import { useRef } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS } from '../../native-chat/appearance/native-chat-appearance-style'
import {
  WORKER_DOCK_SURFACE_CLASS,
  WorkerDockPill
} from '../../native-chat/tools/tasks/dock/WorkerDockPill'
import { openSessionDecisionState } from '../../../../../shared/overhedge-decisions/decision-session'
import { collapseDecisions } from './decision-collapse-store'
import { publishOpenDecisions } from './decision-session-store'
import {
  ComposerStandIn,
  LATER,
  Panel,
  Reply,
  SEVEN,
  TWO,
  agentMessage,
  seedChat,
  words,
  type FixtureReply
} from './decisions-fixture-parts.test-fixture'

const A: FixtureReply = { id: 'msg-a', content: TWO }
const B: FixtureReply = { id: 'msg-b', content: LATER }

function publish(scopeKey: string, replies: readonly FixtureReply[]): readonly string[] {
  const state = openSessionDecisionState(replies.map(agentMessage), words, new Set())
  publishOpenDecisions(scopeKey, state.open, state.superseded)
  return state.open.map((decision) => decision.id)
}

/** The worker chip as the dock draws it, floating at the transcript's end. */
function RunningChip(): React.JSX.Element {
  const pill = useRef<HTMLButtonElement | null>(null)
  return (
    <div className="flex justify-center pb-2">
      <div
        className={`${WORKER_DOCK_SURFACE_CLASS} flex max-w-full overflow-hidden rounded-xl shadow-sm`}
      >
        <WorkerDockPill
          pill={pill}
          glyph="running"
          label="1 running"
          latest="Fix the export job"
          total={1}
          expanded={false}
          listId="fixture-running"
          onToggle={() => {}}
          onEnterList={() => {}}
        />
      </div>
    </div>
  )
}

/** Narrow panes show only the transcript's last line, so the shot stays on the composer's end. */
function Pane({
  replies,
  scopeKey,
  cards
}: {
  replies: readonly FixtureReply[]
  scopeKey: string
  cards: boolean
}): React.JSX.Element {
  return (
    <div className="native-chat-appearance flex flex-col bg-chat-pane">
      <div className="px-3 pt-4 pb-2 sm:px-4">
        <div className={NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS}>
          {cards ? (
            replies.map((reply) => <Reply key={reply.id} reply={reply} scopeKey={scopeKey} />)
          ) : (
            <p className="text-sm text-chat-foreground">The export job finished too.</p>
          )}
        </div>
      </div>
      <RunningChip />
      <Panel scopeKey={scopeKey} />
      <ComposerStandIn />
    </div>
  )
}

type Mode = 'expanded' | 'collapsed' | 'fresh' | 'flash'

function pane(mode: Mode, width: number, replies: readonly FixtureReply[] = [A, B]) {
  const scopeKey = `fixture-decisions-collapse-${mode}-${replies.length}-${width}`
  // Fresh and flash: folded while only the first reply's decisions were open.
  const before = mode === 'fresh' || mode === 'flash' ? replies.slice(0, -1) : replies
  const seed = seedChat(scopeKey, mode === 'flash' ? before : replies)
  return defineFixture({
    width,
    setup: () => {
      seed()
      if (mode !== 'expanded') {
        collapseDecisions(scopeKey, publish(scopeKey, before))
        publish(scopeKey, mode === 'flash' ? before : replies)
      }
    },
    render: () => <Pane replies={replies} scopeKey={scopeKey} cards={width >= 720} />,
    interact:
      mode === 'flash'
        ? async () => {
            // The later reply arrives while folded: the chip pulses once (captured mid-pulse).
            await new Promise((resolve) => setTimeout(resolve, 100))
            publish(scopeKey, replies)
            await new Promise((resolve) => setTimeout(resolve, 350))
          }
        : undefined
  })
}

/** One or two decisions: the inline panel, with the hide arrow leading its heading. */
export const expanded240 = pane('expanded', 240, [A])
export const expanded360 = pane('expanded', 360, [A])
export const expanded1240 = pane('expanded', 1240, [A])
/** Folded with two decisions: the chip reads the same whatever the panel's form. */
export const collapsedTwo320 = pane('collapsed', 320, [A])

export const collapsed240 = pane('collapsed', 240)
export const collapsed320 = pane('collapsed', 320)
export const collapsed360 = pane('collapsed', 360)
export const collapsed720 = pane('collapsed', 720)
export const collapsed1240 = pane('collapsed', 1240)

/** A decision arrived after folding: the chip stays folded in the warning tone with "1 new". */
export const collapsedNew240 = pane('fresh', 240)
export const collapsedNew320 = pane('fresh', 320)
export const collapsedNew360 = pane('fresh', 360)
export const collapsedNew1240 = pane('fresh', 1240)

/** The same arrival seen live: the chip pulses once. */
export const collapsedNewPulse360 = pane('flash', 360)
export const collapsedNewPulse1240 = pane('flash', 1240)

/** Three or more decisions: the folding button bar gets the same hide arrow. */
const SEVEN_REPLIES = SEVEN.slice(0, 4).map((content, index) => ({
  id: `msg-seven-${index}`,
  content
}))
export const manyExpanded240 = pane('expanded', 240, SEVEN_REPLIES)
export const manyExpanded360 = pane('expanded', 360, SEVEN_REPLIES)
export const manyExpanded1240 = pane('expanded', 1240, SEVEN_REPLIES)
export const manyCollapsed360 = pane('collapsed', 360, SEVEN_REPLIES)
