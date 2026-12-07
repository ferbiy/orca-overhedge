// Overhedge: `agentSession.claudeExport`, a Claude chat's conversation as plain text (what Claude
// Code's terminal `/export` writes), on the chat's own host. `preview` only reads the chat's journal;
// `save` writes one new file in the chat's folder and never replaces one. See OVERHEDGE.md,
// "Claude Code panels: /export".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const OVERHEDGE_CLAUDE_EXPORT_METHOD = 'agentSession.claudeExport'
export const OVERHEDGE_CLAUDE_EXPORT_NAME_MAX = 200

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeClaudeExportParams = lazyZodSchema(() =>
  z.object({
    sessionId: z.string().min(1),
    action: z.enum(['preview', 'save']),
    fileName: z.string().min(1).max(OVERHEDGE_CLAUDE_EXPORT_NAME_MAX).optional()
  })
)

export type OverhedgeClaudeExportAction = 'preview' | 'save'

export type OverhedgeClaudeExport = {
  sessionId: string
  /** The chat's folder, where Save writes. */
  cwd?: string
  /** Your messages and Claude's replies in the export. */
  messages: number
  /** UTF-8 size of the export. */
  bytes: number
  /** Long tool outputs kept as their start and end only. */
  shortened: number
  /** The oldest part of a very long chat is left out. */
  truncated: boolean
  /** A name for the file, from the date and the first message. */
  fileName: string
  /** The export itself, for Copy; absent when it is too large to send. */
  text?: string
  /** After a save: the file written. */
  savedPath?: string
  /** After a save: what happened, in words for the user. */
  message?: string
  /** The save was refused (a bad name, a file of that name exists, no folder...). */
  refused?: boolean
}
