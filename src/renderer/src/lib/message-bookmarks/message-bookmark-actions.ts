import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { MessageBookmark } from '../../../../shared/message-bookmarks/message-bookmark-contract'
import type { MessageBookmarkFeed } from './message-bookmark-feed'

function failed(title: string, error: unknown): void {
  toast.error(title, error instanceof Error ? { description: error.message } : undefined)
}

export async function addMessageBookmark(
  feed: MessageBookmarkFeed,
  sessionId: string,
  itemId: string
): Promise<MessageBookmark | null> {
  try {
    return await feed.add(sessionId, itemId)
  } catch (error) {
    failed(translate('messageBookmarks.addFailed', "Couldn't bookmark this message"), error)
    return null
  }
}

/** An empty name goes back to the message's first line. */
export async function renameMessageBookmark(
  feed: MessageBookmarkFeed,
  bookmark: MessageBookmark,
  name: string
): Promise<void> {
  const label = name.trim()
  if (label === (bookmark.label ?? '')) {
    return
  }
  try {
    await feed.rename(bookmark.id, label)
  } catch (error) {
    failed(translate('messageBookmarks.renameFailed', "Couldn't rename this bookmark"), error)
  }
}

export async function removeMessageBookmark(
  feed: MessageBookmarkFeed,
  bookmark: MessageBookmark
): Promise<void> {
  try {
    await feed.remove(bookmark.id)
  } catch (error) {
    failed(translate('messageBookmarks.removeFailed', "Couldn't remove this bookmark"), error)
  }
}
