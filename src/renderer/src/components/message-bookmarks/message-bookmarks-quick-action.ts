import { Bookmark } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { CmdJQuickAction } from '../cmd-j/quick-actions'
import { openMessageBookmarks } from './message-bookmarks-open'

export function getMessageBookmarksQuickAction(): CmdJQuickAction {
  const title = translate('messageBookmarks.menuItem', 'Message bookmarks…')
  return {
    id: 'message-bookmarks',
    kind: 'action',
    title,
    description: translate(
      'messageBookmarks.quickActionDescription',
      'Find and open the messages you bookmarked in any chat'
    ),
    icon: Bookmark,
    verbKeywords: [
      title,
      translate('messageBookmarks.verbs.saved', 'saved messages'),
      translate('messageBookmarks.verbs.pinned', 'pinned messages')
    ],
    isAvailable: () => ({ available: true }),
    run: async () => {
      openMessageBookmarks()
      return { status: 'ok' }
    }
  }
}
