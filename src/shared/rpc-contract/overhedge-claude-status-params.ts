// Overhedge: `agentSession.claudeStatus`, what Claude Code's terminal `/status` shows, read by the
// chat's own host from the Claude process it runs (its `initialize` reply and `system/init` frame)
// and the chat's record. See OVERHEDGE.md, "Claude Code panels: /status".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const OVERHEDGE_CLAUDE_STATUS_METHOD = 'agentSession.claudeStatus'

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeClaudeStatusParams = lazyZodSchema(() =>
  z.object({ sessionId: z.string().min(1) })
)

export type OverhedgeClaudeStatusMcpServer = {
  name: string
  /** As Claude reports it: connected, pending, needs-auth, failed, disabled. */
  status: string
  source?: string
}

export type OverhedgeClaudeStatus = {
  /** The Orca chat. */
  sessionId: string
  /** Whether a Claude process runs for this chat now; the live fields below need one. */
  running: boolean
  /** Claude Code's version (live). */
  version?: string
  /** The model Claude runs (live), else absent. */
  model?: string
  /** The model, effort and Fast mode chosen for this chat in Orca. */
  chosenModel?: string
  effort?: string
  fastMode?: boolean
  /** Claude's permission mode (live), else the one chosen in Orca. */
  permissionMode?: string
  /** The account Claude signed in with (live): its email, organization, plan and provider. */
  account?: { email?: string; organization?: string; plan?: string; provider?: string }
  /** The Orca-managed account the chat runs on, when this host manages Claude accounts. */
  orcaAccount?: string
  /** Where Claude works, and the extra folders it may read. */
  cwd?: string
  additionalDirectories?: string[]
  outputStyle?: string
  /** Claude's own session id (live). */
  claudeSessionId?: string
  /** The Claude config folder (account home) the process runs on. */
  configDir?: string
  /** MCP servers as Claude reported them when it started. */
  mcpServers?: OverhedgeClaudeStatusMcpServer[]
}
