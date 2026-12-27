// Overhedge: `agentSession.claudeHooks`, the hooks Claude Code runs for a chat (what its terminal
// `/hooks` lists), read from the settings files and plugins on the chat's own host. Read-only:
// nothing here writes a settings file. See OVERHEDGE.md, "Claude Code panels: /hooks".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const OVERHEDGE_CLAUDE_HOOKS_METHOD = 'agentSession.claudeHooks'

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeClaudeHooksParams = lazyZodSchema(() =>
  z.object({ sessionId: z.string().min(1) })
)

export type OverhedgeClaudeHooksScope = 'managed' | 'user' | 'project' | 'local' | 'plugin'

export type OverhedgeClaudeHooksSource = {
  scope: OverhedgeClaudeHooksScope
  path: string
  exists: boolean
  /** The plugin's name, for a plugin's hooks file. */
  plugin?: string
  /** Hooks this file defines. */
  count: number
  /** The file exists but could not be read as JSON. */
  error?: string
  /** It sets `disableAllHooks: true`. */
  disablesAll?: boolean
}

export type OverhedgeClaudeHook = {
  /** PreToolUse, PostToolUse, Stop, SessionStart, ... */
  event: string
  matcher?: string
  /** command, prompt, agent, http, ... as written. */
  type: string
  /** The command, prompt or URL it runs. */
  detail?: string
  timeout?: number
  scope: OverhedgeClaudeHooksScope
  path: string
  plugin?: string
}

export type OverhedgeClaudeHooks = {
  sessionId: string
  sources: OverhedgeClaudeHooksSource[]
  hooks: OverhedgeClaudeHook[]
  /** Set when a settings file turns every hook off. */
  allDisabled?: boolean
  /** Hooks left out past the cap. */
  more?: number
}
