/** A chat's message bookmarks live on the host that keeps the chat; spread into the execution-host routes. */
export const MOBILE_MESSAGE_BOOKMARK_RPC_METHODS = [
  'messageBookmarks.list',
  'messageBookmarks.add',
  'messageBookmarks.rename',
  'messageBookmarks.remove',
  'messageBookmarks.subscribe',
  'messageBookmarks.unsubscribe'
] as const
