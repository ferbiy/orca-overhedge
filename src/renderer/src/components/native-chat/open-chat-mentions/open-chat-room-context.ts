// Overhedge: the `@` context of a chat with no room of its own, which still lists the app's open
// chats (OVERHEDGE.md, "Chat mentions of open chats").
import type { ContextType } from 'react'
import type { NativeChatRoomContext } from '../native-chat-room-context'
import type { NativeChatComposerRoom } from '../composer/native-chat-composer-types'

type RoomContext = ContextType<typeof NativeChatRoomContext>

const NO_MEMBERS: NativeChatComposerRoom['mentions'] = []
const NO_VALUES: readonly string[] = []

export function openChatsOnlyRoomContext(agents: NativeChatComposerRoom['mentions']): RoomContext {
  return agents.length > 0
    ? { replies: null, mentions: NO_MEMBERS, withFiles: true, unavailable: NO_VALUES, agents }
    : null
}
