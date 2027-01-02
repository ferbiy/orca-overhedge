import * as z from 'zod'
import { MESSAGE_BOOKMARK_LIMITS } from '../message-bookmarks/message-bookmark-contract'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

const id = () => z.string().min(1).max(512)
const label = () => z.string().trim().max(MESSAGE_BOOKMARK_LIMITS.label)

export const MessageBookmarkListParams = lazyZodSchema(() =>
  z.object({
    sessionId: id().optional(),
    /** Also read each message, to report the ones that are gone. */
    checkMessages: z.boolean().optional()
  })
)
export const MessageBookmarkAddParams = lazyZodSchema(() =>
  z.object({ sessionId: id(), itemId: id(), label: label().optional() })
)
/** An empty label goes back to the message's first line. */
export const MessageBookmarkRenameParams = lazyZodSchema(() =>
  z.object({ id: id(), label: label() })
)
export const MessageBookmarkRemoveParams = lazyZodSchema(() => z.object({ id: id() }))
export const MessageBookmarkSubscribeParams = lazyZodSchema(() => z.object({}))
export const MessageBookmarkUnsubscribeParams = lazyZodSchema(() =>
  z.object({ subscriptionId: id() })
)
