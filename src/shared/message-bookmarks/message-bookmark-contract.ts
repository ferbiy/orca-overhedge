import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const MESSAGE_BOOKMARK_LIMITS = { bookmarks: 2_000, label: 120, preview: 200 } as const

export const MESSAGE_BOOKMARK_METHODS_BY_ACTION = {
  list: 'messageBookmarks.list',
  add: 'messageBookmarks.add',
  rename: 'messageBookmarks.rename',
  remove: 'messageBookmarks.remove',
  subscribe: 'messageBookmarks.subscribe',
  unsubscribe: 'messageBookmarks.unsubscribe'
} as const

export const MessageBookmarkSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().min(1),
    sessionId: z.string().min(1),
    itemId: z.string().min(1),
    /** The message's place in its chat's journal, for ordering. */
    sequence: z.number(),
    label: z.string().min(1).optional(),
    createdAt: z.number(),
    /** The message's first line when it was bookmarked; empty when it had no words. */
    preview: z.string()
  })
)
export type MessageBookmark = z.infer<typeof MessageBookmarkSchema>

export const MessageBookmarkChatSchema = lazyZodSchema(() =>
  z.object({
    sessionId: z.string().min(1),
    workspaceId: z.string(),
    title: z.string().optional(),
    agent: z.string().optional()
  })
)
export type MessageBookmarkChat = z.infer<typeof MessageBookmarkChatSchema>

export const MessageBookmarkSnapshotSchema = lazyZodSchema(() =>
  z.object({
    bookmarks: z.array(MessageBookmarkSchema),
    /** The bookmarks' chats that still exist. Absent when the host could not tell. */
    chats: z.array(MessageBookmarkChatSchema).optional(),
    /** Bookmarks whose message is gone from a chat that still exists; only when asked to check. */
    missing: z.array(z.string()).optional(),
    /** Why the host can't read its bookmarks: `newer_version`. */
    problem: z.string().optional()
  })
)
export type MessageBookmarkSnapshot = z.infer<typeof MessageBookmarkSnapshotSchema>
