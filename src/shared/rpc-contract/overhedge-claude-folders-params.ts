// Overhedge: `agentSession.claudeFolders`, the extra folders a Claude chat may read and edit (what
// Claude Code's terminal `/add-dir` adds), on the chat's own host. Orca keeps the chat's list and
// hands it to the running Claude (`apply_flag_settings`, `permissions.additionalDirectories`); it
// never writes a Claude settings file. See OVERHEDGE.md, "Claude Code panels: /add-dir".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const OVERHEDGE_CLAUDE_FOLDERS_METHOD = 'agentSession.claudeFolders'
export const OVERHEDGE_CLAUDE_FOLDER_PATH_MAX = 4096

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeClaudeFoldersParams = lazyZodSchema(() =>
  z.object({
    sessionId: z.string().min(1),
    action: z.enum(['list', 'add', 'remove']),
    path: z.string().min(1).max(OVERHEDGE_CLAUDE_FOLDER_PATH_MAX).optional()
  })
)

export type OverhedgeClaudeFoldersAction = 'list' | 'add' | 'remove'

export type OverhedgeClaudeFolders = {
  sessionId: string
  /** The folder Claude works in. */
  cwd?: string
  /** Folders added for this chat in Orca (removable here). */
  added: string[]
  /** Other folders the running Claude reports it may use (set at launch; not removable here). */
  fromLaunch: string[]
  /** Whether a Claude process runs now; added folders reach it at once, else when it starts. */
  running: boolean
  /** For add/remove: what happened, in words for the user. */
  message?: string
  /** For add/remove: the change was refused (not a folder, not absolute, already there...). */
  refused?: boolean
}
