// Overhedge: a long chat whose first decision sits far above the answers panel, and a question the
// agent asked again word for word further down. "At the end" is the reader's view before using the
// panel's arrow; "shown" is after pressing row 1's arrow: the transcript scrolled back to the card,
// which pulses. Synthetic text only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS } from '../../native-chat/appearance/native-chat-appearance-style'
import {
  ComposerStandIn,
  Panel,
  Reply,
  TWO,
  seedChat,
  type FixtureReply
} from './decisions-fixture-parts.test-fixture'

const FILLER = [
  'Ran the migration against a copy of production: 12.4 million rows in 6 min, no lock waits.',
  '',
  '- Indexes rebuilt in the background',
  '- Foreign keys validated',
  '- Disk use grew by 3 GB and settled'
].join('\n')

const ASKED_AGAIN = [
  'Still waiting on this one before I touch production:',
  '',
  '> [!DECISION]',
  '> Drop the old `users_old` table now, or keep it for 30 days?',
  '> - Drop now',
  '> - Keep 30 days'
].join('\n')

const REPLIES: readonly FixtureReply[] = [
  { id: 'msg-first', content: TWO },
  ...Array.from({ length: 6 }, (_, index) => ({ id: `msg-filler-${index}`, content: FILLER })),
  { id: 'msg-again', content: ASKED_AGAIN }
]

function LongChat({ scopeKey, height }: { scopeKey: string; height: number }): React.JSX.Element {
  return (
    <div
      className="native-chat-appearance flex flex-col overflow-hidden rounded-md border border-border bg-chat-pane pt-3"
      style={{ height }}
    >
      <div
        data-fixture-transcript=""
        className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-3 pt-4 sm:px-4"
      >
        <div className={NATIVE_CHAT_TRANSCRIPT_COLUMN_CLASS}>
          {REPLIES.map((reply) => (
            <Reply key={reply.id} reply={reply} scopeKey={scopeKey} />
          ))}
        </div>
      </div>
      <Panel scopeKey={scopeKey} />
      <ComposerStandIn />
    </div>
  )
}

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function scrollToEnd(frame: HTMLElement): Promise<void> {
  const transcript = frame.querySelector<HTMLElement>('[data-fixture-transcript]')
  transcript?.scrollTo({ top: transcript.scrollHeight })
  await settle(100)
}

function longChat(name: string, width: number, press: boolean) {
  const scopeKey = `fixture-decisions-show-${name}-${width}`
  return defineFixture({
    width,
    setup: seedChat(scopeKey, REPLIES),
    render: () => <LongChat scopeKey={scopeKey} height={width < 500 ? 820 : 640} />,
    interact: async (frame) => {
      await scrollToEnd(frame)
      if (press) {
        frame.querySelector<HTMLElement>('[data-overhedge-decision-show="msg-first#1"]')?.click()
        // The smooth scroll lands; the pulse lasts 1.2 s, so it is still on.
        await settle(600)
      }
    }
  })
}

/** The reader at the end of a long chat; the asked-again question is listed once, numbered once. */
export const atEnd720 = longChat('end', 720, false)
/** After pressing row 1's arrow: the transcript is back at the first message's card, pulsing. */
export const shown720 = longChat('shown', 720, true)
export const shown320 = longChat('shown', 320, true)
