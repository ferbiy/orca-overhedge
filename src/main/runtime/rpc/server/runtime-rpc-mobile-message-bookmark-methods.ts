import { MOBILE_HOST_UPDATE_RPC_METHODS } from './runtime-rpc-mobile-host-update-methods'

/** A chat's message bookmarks live on the host that keeps the chat. */
const MOBILE_MESSAGE_BOOKMARK_RPC_METHODS = [
  'messageBookmarks.list',
  'messageBookmarks.add',
  'messageBookmarks.rename',
  'messageBookmarks.remove',
  'messageBookmarks.subscribe',
  'messageBookmarks.unsubscribe'
] as const

/** One spread for both: the execution-host routes file sits at its line limit. */
export const MOBILE_BOOKMARK_AND_HOST_UPDATE_RPC_METHODS = [
  ...MOBILE_MESSAGE_BOOKMARK_RPC_METHODS,
  ...MOBILE_HOST_UPDATE_RPC_METHODS
] as const
