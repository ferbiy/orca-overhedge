// Overhedge: the host a workspace lives on, as the Move dialog's RPC target.
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { runtimeRpcTargetForAuthorityKey } from '@/runtime/rpc/targets/runtime-client-target'
import type { WorktreeRuntimeOwnerState } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { isMoveChatsKnownUnsupported } from './move-chats-client'
import type { OverhedgeMoveChatsRequest } from './move-chats-open'

function targetKey(target: RuntimeClientTarget): string {
  return target.kind === 'local' ? 'local' : target.environmentId
}

/** One request for the workspaces of the first one's host (the dialog talks to one host); null
 *  when none has a host Orca can call or that host cannot move chats. */
export function moveChatsRequestForWorkspaces(
  state: WorktreeRuntimeOwnerState,
  worktreeIds: readonly string[]
): OverhedgeMoveChatsRequest | null {
  let target: RuntimeClientTarget | null = null
  const workspaceIds: string[] = []
  for (const id of worktreeIds) {
    const own = runtimeRpcTargetForAuthorityKey(getExecutionHostIdForWorktree(state, id))
    if (!own) {
      continue
    }
    target ??= own
    if (targetKey(own) === targetKey(target)) {
      workspaceIds.push(id)
    }
  }
  if (!target || isMoveChatsKnownUnsupported(target)) {
    return null
  }
  return { target, workspaceIds }
}
