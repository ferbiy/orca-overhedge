// Overhedge: the store fields a chat tab's owning host is resolved from
// (`structuredAgentSessionOwnerForTab`): the tab maps plus upstream's workspace owner keys. Fork
// components subscribe to these alone instead of every store write.
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'

export const OVERHEDGE_TAB_OWNER_FIELDS = ['unifiedTabsByWorktree', ...workspaceOwnerKeys] as const
