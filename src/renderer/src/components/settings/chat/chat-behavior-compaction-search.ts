import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { getChatFollowSettingEntry } from '../../overhedge/chat-scroll/chat-follow-setting-search'

export function getChatBehaviorCompactionEntries() {
  return {
    // Overhedge: added here because chat-behavior-search.ts is at its line limit.
    followNewMessages: getChatFollowSettingEntry(),
    idleCompaction: {
      targetSectionId: 'chat-idle-compaction',
      title: translate(
        'components.settings.nativeChat.idleCompactionTitle',
        'Compact idle Claude chats'
      ),
      description: translate(
        'components.settings.nativeChat.idleCompactionCopy',
        "When a Claude chat over 200k tokens sits idle for most of an hour, compacts it before Claude's prompt cache expires, so your next message costs far less of your usage. Claude Code does the same in a terminal."
      ),
      keywords: [
        ...translateSearchKeyword(
          'components.settings.nativeChat.idleCompactionSearchCompact',
          'compact'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.idleCompactionSearchCache',
          'cache'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.idleCompactionSearchUsage',
          'usage'
        )
      ]
    },
    backgroundCompaction: {
      targetSectionId: 'chat-background-compaction',
      title: translate(
        'components.settings.nativeChat.backgroundCompactionTitle',
        'Background compaction'
      ),
      description: translate(
        'components.settings.nativeChat.backgroundCompactionCopy',
        'Prepare context summaries while the agent works in Codex, Claude, Pi, and OpenCode 2.3.1+. Precomputed summaries count toward usage even if the chat ends before compacting.'
      ),
      keywords: [
        ...translateSearchKeyword(
          'components.settings.nativeChat.backgroundCompactionSearchCompact',
          'compact'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.backgroundCompactionSearchBackground',
          'background'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.backgroundCompactionSearchContext',
          'context'
        )
      ]
    }
  }
}
