// Overhedge: the fork's own lazy RPC groups, spread into DEFAULT_LAZY_RPC_METHOD_GROUPS
// (OVERHEDGE.md: Stats & Usage, decision alerts, fork self-update, team orchestrators).
import { prefixRpcMethodGroup as group, type LazyRpcMethodGroup } from '../lazy-rpc-method-group'

export const OVERHEDGE_LAZY_RPC_METHOD_GROUPS = [
  group(
    ['overhedge.usage.'],
    async () => (await import('./host-management/overhedge-usage-range')).OVERHEDGE_USAGE_METHODS
  ),
  // The decision alerts' sound, read from this computer's own Orca.
  group(
    [],
    async () => (await import('../../../chat-routing/decision-sound-rpc')).DECISION_SOUND_METHODS,
    { exactNames: ['overhedge.decisionSound'] }
  ),
  // The fork's own update check and one-click install (OVERHEDGE.md, "Fork self-update").
  group(
    ['overhedge.selfUpdate.'],
    async () =>
      (await import('../../../overhedge-self-update/self-update-rpc')).OVERHEDGE_SELF_UPDATE_METHODS
  ),
  // This computer's team servers.
  group(
    ['overhedge.team.'],
    async () =>
      (await import('../../../overhedge-team/team-client-methods')).OVERHEDGE_TEAM_CLIENT_METHODS
  ),
  // Bookmarked chat messages, kept on this host for every client.
  group(
    ['messageBookmarks.'],
    async () =>
      (await import('../../../message-bookmarks/message-bookmark-rpc')).MESSAGE_BOOKMARK_METHODS,
    { streamingNames: ['messageBookmarks.subscribe'] }
  ),
  // Updates that other tools on this host announce.
  group(
    ['updateNotices.'],
    async () => (await import('../../../update-notices/update-notice-rpc')).UPDATE_NOTICE_METHODS,
    { streamingNames: ['updateNotices.subscribe'] }
  )
] as const satisfies readonly LazyRpcMethodGroup[]
