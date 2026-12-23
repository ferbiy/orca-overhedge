import {
  filterNativeChatRailItems,
  nativeChatRailRowDisplay
} from '../native-chat/viewport/rail/native-chat-rail-filter'
import type { NativeChatRailItem } from '../native-chat/viewport/rail/native-chat-message-rail-items'
import type {
  MessageBookmark,
  MessageBookmarkChat
} from '../../../../shared/message-bookmarks/message-bookmark-contract'
import type { MessageBookmarkFeed } from '@/lib/message-bookmarks/message-bookmark-feed'

export type MessageBookmarkRowData = {
  bookmark: MessageBookmark
  /** The name's matched part, when the search matched the name. */
  mark: { start: number; end: number } | null
  title: string
}

function railItem(id: string, text: string): NativeChatRailItem {
  return { id, slotIndex: null, text, hasImages: false, timestamp: null }
}

/** The rail's own search, over each bookmark's name first and then its message's first line. */
export function searchMessageBookmarks(
  bookmarks: readonly MessageBookmark[],
  query: string,
  unnamed: string
): MessageBookmarkRowData[] {
  const names = new Map(
    filterNativeChatRailItems(
      bookmarks.map((entry) => railItem(entry.id, entry.label ?? entry.preview)),
      query
    ).map(({ item, match }) => [item.id, match] as const)
  )
  const previews = new Set(
    filterNativeChatRailItems(
      bookmarks.map((entry) => railItem(entry.id, entry.preview)),
      query
    ).map(({ item }) => item.id)
  )
  return bookmarks.flatMap((bookmark) => {
    if (!names.has(bookmark.id) && !previews.has(bookmark.id)) {
      return []
    }
    const name = bookmark.label || bookmark.preview || unnamed
    const { text, mark } = nativeChatRailRowDisplay(name, names.get(bookmark.id) ?? null, 24)
    return [{ bookmark, title: text, mark }]
  })
}

export type MessageBookmarkHostList = {
  key: string
  name: string
  feed: MessageBookmarkFeed
  bookmarks: readonly MessageBookmark[]
  chats: ReadonlyMap<string, MessageBookmarkChat> | null
  missing: ReadonlySet<string>
}

export type MessageBookmarkGroup = {
  key: string
  host: MessageBookmarkHostList
  sessionId: string
  /** Null when the chat is gone; undefined when its host could not say. */
  chat: MessageBookmarkChat | null | undefined
  rows: MessageBookmarkRowData[]
}

/** One group per chat, the chat bookmarked last first; a chat whose title matches keeps all its rows. */
export function groupMessageBookmarks(
  hosts: readonly MessageBookmarkHostList[],
  query: string,
  unnamed: string
): MessageBookmarkGroup[] {
  const groups: (MessageBookmarkGroup & { newest: number })[] = []
  for (const host of hosts) {
    const bySession = Map.groupBy(host.bookmarks, (entry) => entry.sessionId)
    for (const [sessionId, bookmarks] of bySession) {
      const chat = host.chats ? (host.chats.get(sessionId) ?? null) : undefined
      const ordered = bookmarks.toSorted((a, b) => a.sequence - b.sequence)
      const titleMatches =
        filterNativeChatRailItems([railItem(sessionId, chat?.title ?? '')], query).length > 0
      const rows = searchMessageBookmarks(ordered, titleMatches ? '' : query, unnamed)
      if (rows.length > 0) {
        groups.push({
          key: `${host.key}:${sessionId}`,
          host,
          sessionId,
          chat,
          rows,
          newest: Math.max(...bookmarks.map((entry) => entry.createdAt))
        })
      }
    }
  }
  return groups.sort((a, b) => b.newest - a.newest)
}
