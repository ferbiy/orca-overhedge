import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react'
import {
  messageBookmarkFeed,
  type MessageBookmarkFeed,
  type MessageBookmarkFeedState
} from '@/lib/message-bookmarks/message-bookmark-feed'
import type { MessageBookmark } from '../../../../shared/message-bookmarks/message-bookmark-contract'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export type MessageBookmarkScopeValue = { feed: MessageBookmarkFeed; sessionId: string }

/** The chat whose messages can be bookmarked; null where a transcript has no bookmarks. */
const MessageBookmarkScopeContext = createContext<MessageBookmarkScopeValue | null>(null)

export function MessageBookmarkScope({
  target,
  sessionId,
  children
}: {
  target: RuntimeClientTarget
  sessionId: string
  children: React.ReactNode
}): React.JSX.Element {
  const feed = messageBookmarkFeed(target)
  const value = useMemo(() => ({ feed, sessionId }), [feed, sessionId])
  return <MessageBookmarkScopeContext value={value}>{children}</MessageBookmarkScopeContext>
}

export function useMessageBookmarkScope(): MessageBookmarkScopeValue | null {
  return useContext(MessageBookmarkScopeContext)
}

const noSubscription = (): (() => void) => () => {}

function useFeedValue<T>(
  scope: MessageBookmarkScopeValue | null,
  select: (state: MessageBookmarkFeedState) => T,
  none: T
): T {
  return useSyncExternalStore(scope?.feed.subscribe ?? noSubscription, () =>
    scope ? select(scope.feed.read()) : none
  )
}

/** Null when this message cannot be bookmarked here: no scope, or a host without bookmarks. */
export function useMessageBookmark(
  itemId: string
): (MessageBookmarkScopeValue & { bookmark: MessageBookmark | null }) | null {
  const scope = useMessageBookmarkScope()
  const sessionId = scope?.sessionId
  const bookmark = useFeedValue(
    scope,
    useCallback(
      (state) =>
        state.bookmarks.find((entry) => entry.itemId === itemId && entry.sessionId === sessionId) ??
        null,
      [itemId, sessionId]
    ),
    null
  )
  const offered = useFeedValue(
    scope,
    (state) => state.status === 'ready' || state.status === 'offline',
    false
  )
  return scope && offered ? { ...scope, bookmark } : null
}

const NO_BOOKMARKS: readonly MessageBookmark[] = []
const NONE_MISSING: ReadonlySet<string> = new Set()

/** This chat's bookmarks in message order. */
export function useChatMessageBookmarks(scope: MessageBookmarkScopeValue | null): {
  bookmarks: readonly MessageBookmark[]
  missing: ReadonlySet<string>
} {
  const all = useFeedValue(scope, (state) => state.bookmarks, NO_BOOKMARKS)
  const missing = useFeedValue(scope, (state) => state.missing, NONE_MISSING)
  const sessionId = scope?.sessionId
  const bookmarks = useMemo(
    () =>
      all
        .filter((entry) => entry.sessionId === sessionId)
        .sort((a, b) => a.sequence - b.sequence || a.createdAt - b.createdAt),
    [all, sessionId]
  )
  return { bookmarks, missing }
}
