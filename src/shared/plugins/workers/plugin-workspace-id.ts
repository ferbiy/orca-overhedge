import { parseWorkspaceKey } from '../../workspace/identity/workspace-scope'

/**
 * The id `workspace.list` gives a workspace: its host-qualified identity when it has one (no path,
 * and it survives the folder moving), else the raw id. Folder workspaces keep their `folder:` key,
 * except on a WSL host: only the identity names that host.
 */
export function pluginWorkspaceId(row: { id: string; identityKey?: string | null }): string {
  return row.identityKey &&
    (parseWorkspaceKey(row.id)?.type !== 'folder' || row.identityKey.startsWith('wt2:runtime%3A'))
    ? `identity:${row.identityKey}`
    : row.id
}
