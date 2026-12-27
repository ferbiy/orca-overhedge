// Overhedge: `/add-dir` for a Claude chat. Orca keeps the chat's extra folders and hands them to
// its running Claude as `permissions.additionalDirectories` through `apply_flag_settings`, which
// Claude merges into its launch flags (checked on Claude Code 2.1.333: other flag settings stay,
// a new list replaces the old one, nothing is written to a settings file). A restarted Claude gets
// them again when Orca publishes it (claude-chat-status-sessions.ts).
import { isAbsolute, normalize } from 'node:path'
import { stat } from 'node:fs/promises'
import type { OverhedgeClaudeFolders } from '../../shared/rpc-contract/overhedge-claude-folders-params'

export const CLAUDE_FOLDERS_APPLY_TIMEOUT_MS = 10_000

export type ClaudeFoldersDeps = {
  /** The chat's stored folders, and a write of the whole list. */
  get: () => Promise<string[]>
  set: (folders: readonly string[]) => Promise<void>
  /** Hands the list to the running Claude; absent when none runs. */
  apply?: (folders: readonly string[]) => Promise<void>
  isDirectory: (path: string) => Promise<boolean>
  /** What the running Claude reports it may use (`system/init` `additional_directories`). */
  reported: readonly string[]
  cwd?: string
}

export async function isHostDirectory(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null))?.isDirectory() === true
}

function view(
  sessionId: string,
  deps: ClaudeFoldersDeps,
  added: readonly string[],
  extra: { message?: string; refused?: boolean } = {}
): OverhedgeClaudeFolders {
  const mine = new Set(added)
  return {
    sessionId,
    ...(deps.cwd ? { cwd: deps.cwd } : {}),
    added: [...added],
    fromLaunch: deps.reported.filter((folder) => !mine.has(folder)),
    running: deps.apply !== undefined,
    ...extra
  }
}

export async function runClaudeFolders(
  sessionId: string,
  action: 'list' | 'add' | 'remove',
  rawPath: string | undefined,
  deps: ClaudeFoldersDeps
): Promise<OverhedgeClaudeFolders> {
  const current = await deps.get()
  if (action === 'list') {
    return view(sessionId, deps, current)
  }
  const path = rawPath?.trim() ? normalize(rawPath.trim()) : ''
  if (!path || !isAbsolute(path)) {
    return view(sessionId, deps, current, {
      refused: true,
      message: 'Give the full path of a folder on the computer this chat runs on.'
    })
  }
  if (action === 'remove' && !current.includes(path)) {
    return view(sessionId, deps, current, {
      refused: true,
      message: `${path} was not added to this chat.`
    })
  }
  if (action === 'add') {
    if (current.includes(path) || path === deps.cwd) {
      return view(sessionId, deps, current, {
        refused: true,
        message: `Claude can already use ${path} in this chat.`
      })
    }
    if (!(await deps.isDirectory(path))) {
      return view(sessionId, deps, current, {
        refused: true,
        message: `${path} is not a folder on the computer this chat runs on.`
      })
    }
  }
  const next = action === 'add' ? [...current, path] : current.filter((folder) => folder !== path)
  await deps.set(next)
  let applied = true
  if (deps.apply) {
    applied = await deps.apply(next).then(
      () => true,
      () => false
    )
  }
  const verb = action === 'add' ? 'can now read and edit' : 'no longer gets'
  const message = !deps.apply
    ? `Saved: Claude ${action === 'add' ? 'gets' : 'no longer gets'} ${path} when it starts in this chat.`
    : applied
      ? `Claude ${verb} ${path} in this chat.`
      : `Saved, but the running Claude did not take the change; it applies when Claude next starts.`
  return view(sessionId, deps, next, { message })
}

/** The row a bare `/add-dir` gets where no panel opens (the phone, an older desktop). */
export function claudeFoldersLine(folders: OverhedgeClaudeFolders): string {
  const added = folders.added.length ? folders.added.join(', ') : 'none'
  const launch = folders.fromLaunch.length
    ? ` Set at launch: ${folders.fromLaunch.join(', ')}.`
    : ''
  return `Folders added to this chat: ${added}.${launch} Send /add-dir <full path> to add one; on the desktop, /add-dir opens the list with Remove.`
}
