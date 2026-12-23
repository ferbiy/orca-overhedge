import { parseWorkspaceKey } from '../../workspace/identity/workspace-scope'

/**
 * The id `workspace.list` gives a workspace: its host-qualified identity when it has one (no path,
 * and it survives the folder moving), else the raw id. Folder workspaces keep their `folder:` key.
 */
export function pluginWorkspaceId(row: { id: string; identityKey?: string | null }): string {
  return row.identityKey && parseWorkspaceKey(row.id)?.type !== 'folder'
    ? `identity:${row.identityKey}`
    : row.id
}
