// Overhedge: `agentSession.claudeMemory`, the memory files Claude Code reads for a chat, as its
// terminal `/memory` lists them, read on the chat's own host. Read-only: nothing here writes.
// See OVERHEDGE.md, "Claude Code panels: /memory".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const OVERHEDGE_CLAUDE_MEMORY_METHOD = 'agentSession.claudeMemory'

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeClaudeMemoryParams = lazyZodSchema(() =>
  z.object({ sessionId: z.string().min(1) })
)

/** Where a file sits in Claude Code's memory order (managed first, auto memory last). */
export type OverhedgeClaudeMemoryScope =
  | 'managed'
  | 'user'
  | 'parent'
  | 'project'
  | 'project-dir'
  | 'local'
  | 'auto'

export type OverhedgeClaudeMemoryFile = {
  scope: OverhedgeClaudeMemoryScope
  path: string
  exists: boolean
  bytes?: number
  /** Milliseconds since the epoch. */
  modifiedAt?: number
  /** The file's start, for reading in place; the editor shows the rest. */
  preview?: string
  previewTruncated?: boolean
}

export type OverhedgeClaudeMemory = {
  sessionId: string
  /** The folder Claude works in, when known. */
  cwd?: string
  /** CLAUDE.md files in the order Claude reads them. */
  files: OverhedgeClaudeMemoryFile[]
  /** Auto memory (Claude's own notes), when the running Claude reported its folder. */
  autoMemory?: { dir: string; files: OverhedgeClaudeMemoryFile[]; more?: number }
}
