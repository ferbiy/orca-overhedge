import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  NATIVE_CHAT_APPEARANCE_ROOT_CLASS,
  nativeChatAppearanceStyle
} from '../../native-chat/appearance/native-chat-appearance-style'
import { NativeChatJumpToLatest } from '../../native-chat/viewport/scroll/NativeChatJumpToLatest'
import { ComposerStandIn } from '../decisions/decisions-fixture-parts.test-fixture'
import { ChatScrollGlow } from './ChatScrollGlow'

const PROSE = [
  'The reconnect path retries the relay handshake before it replays buffered output, so a stalled socket shows up as a slow first frame rather than a dropped session.',
  'I traced the stall to the worktree sync: it waits for the remote index lock, and the lock holder is the previous connection that never released it after the laptop slept.',
  'Releasing the lock on disconnect fixes the overnight case. The remaining risk is a second client attaching during the grace window, which the lease check already rejects.',
  'Next I will run the remote suite against a paired Linux host and confirm the replay order matches the local transcript.'
]

function Transcript({ more }: { more: boolean }): React.JSX.Element {
  const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  return (
    <div
      data-native-chat-root="true"
      className={`${NATIVE_CHAT_APPEARANCE_ROOT_CLASS} relative flex h-96 flex-col bg-chat-canvas text-sm text-chat-foreground`}
      style={nativeChatAppearanceStyle({ theme })}
    >
      <div className="relative min-h-0 flex-1">
        <div className="h-full space-y-3 overflow-hidden px-4 pt-3">
          {PROSE.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        <ChatScrollGlow visible={more} />
        <NativeChatJumpToLatest visible={more} onJump={() => {}} />
      </div>
      <ComposerStandIn />
    </div>
  )
}

export const moreBelow = defineFixture({ width: 900, render: () => <Transcript more /> })
export const moreBelowNarrow = defineFixture({ width: 340, render: () => <Transcript more /> })
export const atEnd = defineFixture({ width: 900, render: () => <Transcript more={false} /> })
