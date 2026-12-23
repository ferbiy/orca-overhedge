import { createContext, useContext, useEffect, useState } from 'react'
import {
  MESSAGE_BOOKMARK_METHODS_BY_ACTION as METHOD,
  MessageBookmarkSnapshotSchema
} from '../../../../../../src/shared/message-bookmarks/message-bookmark-contract'
import type { NativeChatMessage } from '../../../../../../src/shared/native-chat/native-chat-types'
import { isNativeChatTemporaryUserMessage } from '../../../../../../src/shared/native-chat/transcript/pending-sends/native-chat-pending-sends'
import { isMobileMethodUnavailableError } from '../../../../transport/rpc/mobile-method-unavailable'
import type { RpcClient } from '../../../../transport/rpc/rpc-client-contract'

export type MobileMessageBookmarkScope = { client: RpcClient; sessionId: string }

export const MobileMessageBookmarkContext = createContext<MobileMessageBookmarkScope | null>(null)

export type MobileMessageBookmark = {
  /** False until the host has said whether this message is bookmarked. */
  ready: boolean
  bookmarked: boolean
  /** Rejects when the host refused or did not answer. */
  toggle: () => Promise<void>
}

/** The pressed message's bookmark on its host; null where it can't have one. */
export function useMobileMessageBookmark(message: NativeChatMessage): MobileMessageBookmark | null {
  const scope = useContext(MobileMessageBookmarkContext)
  // Undefined until read; null when the message has no bookmark.
  const [bookmarkId, setBookmarkId] = useState<string | null | undefined>(undefined)
  const [unsupported, setUnsupported] = useState(false)
  const itemId = message.id
  useEffect(() => {
    if (!scope) {
      return
    }
    let current = true
    void scope.client
      .sendRequest(METHOD.list, { sessionId: scope.sessionId })
      .then((response) => {
        if (
          current &&
          !response.ok &&
          isMobileMethodUnavailableError(response.error.code, response.error.message)
        ) {
          setUnsupported(true)
          return
        }
        const answer = response.ok ? MessageBookmarkSnapshotSchema.safeParse(response.result) : null
        if (current && answer?.success) {
          setBookmarkId(answer.data.bookmarks.find((entry) => entry.itemId === itemId)?.id ?? null)
        }
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [scope, itemId])
  if (
    !scope ||
    unsupported ||
    message.source !== 'transcript' ||
    message.role === 'system' ||
    message.from ||
    isNativeChatTemporaryUserMessage(message)
  ) {
    return null
  }
  return {
    ready: bookmarkId !== undefined,
    bookmarked: Boolean(bookmarkId),
    toggle: async () => {
      const response = await (bookmarkId
        ? scope.client.sendRequest(METHOD.remove, { id: bookmarkId })
        : scope.client.sendRequest(METHOD.add, { sessionId: scope.sessionId, itemId }))
      if (!response.ok) {
        throw new Error(response.error.message)
      }
    }
  }
}
