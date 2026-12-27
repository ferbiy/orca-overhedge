// Overhedge: an agent message's words as its transcript row draws them, without the renderer's
// translations, so a host can find the same decisions the open chat shows.
import type { NativeChatMessage } from '../native-chat/native-chat-types'
import { deriveNativeChatRowContent } from '../native-chat/transcript/row-content/native-chat-row-content'
import { withoutSentImagePromptMarkers } from '../native-chat/transcript/images/native-chat-sent-image-prompt-markers'
import { nativeChatBlocksInOwnWords } from '../native-chat/transcript/pending-sends/native-chat-stopped-before-start'

export function decisionMessageWords(message: NativeChatMessage): string {
  return message.role === 'reasoning'
    ? ''
    : deriveNativeChatRowContent(nativeChatBlocksInOwnWords(withoutSentImagePromptMarkers(message)))
        .markdown
}
