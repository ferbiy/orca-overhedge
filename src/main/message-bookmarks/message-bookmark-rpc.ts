import { randomUUID } from 'node:crypto'
import {
  MESSAGE_BOOKMARK_METHODS_BY_ACTION as METHOD,
  type MessageBookmark,
  type MessageBookmarkChat,
  type MessageBookmarkSnapshot
} from '#shared/message-bookmarks/message-bookmark-contract'
import { messageBookmarkPreview } from '#shared/message-bookmarks/message-bookmark-preview'
import {
  MessageBookmarkAddParams,
  MessageBookmarkListParams,
  MessageBookmarkRemoveParams,
  MessageBookmarkRenameParams,
  MessageBookmarkSubscribeParams,
  MessageBookmarkUnsubscribeParams
} from '#shared/rpc-contract/message-bookmark-params'
import { defineMethod, defineStreamingMethod, type RpcContext } from '../runtime/rpc/core'
import { InvalidArgumentError } from '../runtime/rpc/rpc-argument-errors'
import { requireInstalledStructuredHost } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import { MessageBookmarkError, messageBookmarkStore } from './message-bookmark-store'

/** Checking a chat opens its saved journal, so one request checks only the newest bookmarks' chats. */
const MAX_CHECKED_CHATS = 50

type ChatHost = Awaited<ReturnType<typeof requireInstalledStructuredHost>>

async function chatHost(ctx: RpcContext): Promise<ChatHost | null> {
  try {
    return await requireInstalledStructuredHost(ctx, undefined, true)
  } catch {
    // Without a chat host the bookmarks still list; whether their chats exist stays unknown.
    return null
  }
}

function existingChats(
  host: ChatHost,
  bookmarks: readonly MessageBookmark[]
): MessageBookmarkChat[] {
  return [...new Set(bookmarks.map((bookmark) => bookmark.sessionId))].flatMap((sessionId) => {
    const chat = host.deps.store.getConversation(sessionId)
    return chat
      ? [
          {
            sessionId,
            workspaceId: chat.location.workspaceId,
            agent: chat.provider,
            ...(chat.conversationName ? { title: chat.conversationName } : {})
          }
        ]
      : []
  })
}

async function missingMessages(
  host: ChatHost,
  bookmarks: readonly MessageBookmark[],
  chats: readonly MessageBookmarkChat[]
): Promise<string[]> {
  const known = new Set(chats.map((chat) => chat.sessionId))
  const newestFirst = bookmarks.toReversed().filter((entry) => known.has(entry.sessionId))
  const checked = new Set(
    [...new Set(newestFirst.map((entry) => entry.sessionId))].slice(0, MAX_CHECKED_CHATS)
  )
  const missing: string[] = []
  for (const bookmark of newestFirst) {
    if (!checked.has(bookmark.sessionId)) {
      continue
    }
    try {
      if (!(await host.historyItem(bookmark.sessionId, bookmark.itemId))) {
        missing.push(bookmark.id)
      }
    } catch {
      // An unreadable chat is not proof that its message is gone.
      checked.delete(bookmark.sessionId)
    }
  }
  return missing
}

async function snapshot(
  ctx: RpcContext,
  options: { sessionId?: string; checkMessages?: boolean } = {}
): Promise<MessageBookmarkSnapshot> {
  let saved: readonly MessageBookmark[]
  try {
    saved = await messageBookmarkStore().list()
  } catch (error) {
    if (error instanceof MessageBookmarkError && error.code === 'bookmarks_newer_version') {
      // An answer, not a failure: asking again can't change it.
      return { bookmarks: [], problem: 'newer_version' }
    }
    throw error
  }
  const bookmarks = saved.filter(
    (entry) => options.sessionId === undefined || entry.sessionId === options.sessionId
  )
  const host = bookmarks.length > 0 ? await chatHost(ctx) : null
  if (!host) {
    return { bookmarks }
  }
  const chats = existingChats(host, bookmarks)
  return {
    bookmarks,
    chats,
    ...(options.checkMessages ? { missing: await missingMessages(host, bookmarks, chats) } : {})
  }
}

export const MESSAGE_BOOKMARK_METHODS = [
  defineMethod({
    name: METHOD.list,
    permission: 'workspace',
    callers: { phone: 'execution-host', teammate: 'refused' },
    share: 'not-shared',
    params: MessageBookmarkListParams,
    handler: (params, ctx) => snapshot(ctx, params)
  }),
  defineMethod({
    name: METHOD.add,
    permission: 'workspace',
    callers: { phone: 'execution-host', teammate: 'refused' },
    share: 'not-shared',
    params: MessageBookmarkAddParams,
    handler: async ({ sessionId, itemId, label }, ctx): Promise<{ bookmark: MessageBookmark }> => {
      const host = await requireInstalledStructuredHost(ctx, sessionId, true)
      const item = await host.historyItem(sessionId, itemId)
      if (item?.body.kind !== 'message') {
        throw new InvalidArgumentError('That message is no longer in this chat.')
      }
      return {
        bookmark: await messageBookmarkStore().add({
          sessionId,
          itemId,
          sequence: item.sequence,
          preview: messageBookmarkPreview(item.body.blocks),
          ...(label ? { label } : {})
        })
      }
    }
  }),
  defineMethod({
    name: METHOD.rename,
    permission: 'workspace',
    callers: { phone: 'execution-host', teammate: 'refused' },
    share: 'not-shared',
    params: MessageBookmarkRenameParams,
    handler: async ({ id, label }): Promise<{ bookmark: MessageBookmark }> => ({
      bookmark: await messageBookmarkStore().rename(id, label)
    })
  }),
  defineMethod({
    name: METHOD.remove,
    permission: 'workspace',
    callers: { phone: 'execution-host', teammate: 'refused' },
    share: 'not-shared',
    params: MessageBookmarkRemoveParams,
    handler: async ({ id }): Promise<{ removed: boolean }> => ({
      removed: await messageBookmarkStore().remove(id)
    })
  }),
  defineStreamingMethod({
    name: METHOD.subscribe,
    permission: 'workspace',
    callers: { phone: 'execution-host', teammate: 'refused' },
    share: 'not-shared',
    params: MessageBookmarkSubscribeParams,
    handler: (_params, ctx, emit) =>
      new Promise<void>((resolve) => {
        if (ctx.signal?.aborted) {
          resolve()
          return
        }
        const key = `message-bookmarks:${ctx.connectionId ?? 'local'}:${randomUUID()}`
        const close = (): void => ctx.runtime.parts.events.subscriptions.cleanup(key)
        let open = true
        // One send at a time, each read when it starts, so the last frame is always the newest.
        let sending = Promise.resolve()
        const send = (): void => {
          sending = sending.then(async () => {
            try {
              const next = open ? await snapshot(ctx) : null
              if (open && next) {
                emit(next)
              }
            } catch (error) {
              // Ending the stream makes the client ask again, instead of showing a stale list.
              console.warn('[message-bookmarks] could not send the bookmarks', error)
              close()
            }
          })
        }
        const stop = messageBookmarkStore().onChanged(send)
        ctx.runtime.parts.events.subscriptions.register(
          key,
          () => {
            open = false
            stop()
            ctx.signal?.removeEventListener('abort', close)
            // A relay holds a stream's id until its end frame.
            emit({ type: 'end' })
            resolve()
          },
          ctx.connectionId,
          ctx.requestId
        )
        ctx.signal?.addEventListener('abort', close, { once: true })
        send()
      })
  }),
  defineMethod({
    name: METHOD.unsubscribe,
    permission: 'workspace',
    callers: { phone: 'execution-host', teammate: 'refused' },
    share: 'not-shared',
    params: MessageBookmarkUnsubscribeParams,
    handler: ({ subscriptionId }, { runtime, connectionId }): { unsubscribed: true } => {
      runtime.parts.events.subscriptions.releaseByRequest(connectionId, subscriptionId)
      return { unsubscribed: true }
    }
  })
]
