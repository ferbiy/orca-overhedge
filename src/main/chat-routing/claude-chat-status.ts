// Overhedge: what `/status` shows for a Claude chat, from the chat's record and (when Claude runs)
// its `initialize` reply and `system/init` frame. Used by `agentSession.claudeStatus` (the desktop
// panel) and by the one-line row a `/status` sent from a phone or older desktop gets.
import type {
  OverhedgeClaudeStatus,
  OverhedgeClaudeStatusMcpServer
} from '../../shared/rpc-contract/overhedge-claude-status-params'
import type { ClaudeChatStatusSession } from '../claude/chat-status/claude-chat-status-sessions'

/** A live process answers at once; this only covers one still starting. */
export const CLAUDE_STATUS_FACTS_WAIT_MS = 1500
const MAX_MCP_SERVERS = 200
const MAX_DIRECTORIES = 50
const MAX_TEXT = 500

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(source: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = source?.[key]
  return typeof value === 'string' && value.length > 0 ? value.slice(0, MAX_TEXT) : undefined
}

function mcpServers(value: unknown): OverhedgeClaudeStatusMcpServer[] | undefined {
  if (!Array.isArray(value)) {
    return undefined
  }
  return value.slice(0, MAX_MCP_SERVERS).flatMap((entry) => {
    const name = isRecord(entry) ? text(entry, 'name') : undefined
    if (!isRecord(entry) || name === undefined) {
      return []
    }
    const source = text(entry, 'source')
    return [{ name, status: text(entry, 'status') ?? 'unknown', ...(source ? { source } : {}) }]
  })
}

function directories(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined
  }
  const list = value
    .filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
    .slice(0, MAX_DIRECTORIES)
  return list.length > 0 ? list : undefined
}

/** Sets an optional field only when there is a value, so answers carry no `undefined` keys. */
function assign<T, K extends keyof T>(target: T, key: K, value: T[K] | undefined): void {
  if (value !== undefined) {
    target[key] = value
  }
}

export type ClaudeChatStatusInput = {
  sessionId: string
  record: {
    options?: Record<string, string>
    permissionMode?: string
    launchDirectory?: string
  }
  /** Live facts; absent when no Claude process runs for the chat. */
  live?: {
    providerSessionId: string
    cwd: string
    configDir: string
    initialization: unknown
    init: Record<string, unknown> | undefined
  }
  orcaAccount?: string
}

export function claudeChatStatusFrom(input: ClaudeChatStatusInput): OverhedgeClaudeStatus {
  const { record, live } = input
  const reply = live && isRecord(live.initialization) ? live.initialization : undefined
  const init = live?.init
  const signedIn = isRecord(reply?.account) ? reply.account : undefined
  const account: NonNullable<OverhedgeClaudeStatus['account']> = {}
  assign(account, 'email', text(signedIn, 'email'))
  assign(account, 'organization', text(signedIn, 'organization'))
  assign(account, 'plan', text(signedIn, 'subscriptionType'))
  assign(account, 'provider', text(signedIn, 'apiProvider'))
  const fast = record.options?.fastMode
  const status: OverhedgeClaudeStatus = { sessionId: input.sessionId, running: live !== undefined }
  assign(status, 'version', text(reply, 'claude_code_version') ?? text(init, 'claude_code_version'))
  assign(status, 'model', text(init, 'model'))
  assign(status, 'chosenModel', record.options?.model || undefined)
  assign(status, 'effort', record.options?.effort || undefined)
  assign(status, 'fastMode', fast === undefined ? undefined : fast === 'true')
  assign(
    status,
    'permissionMode',
    text(init, 'permissionMode') ??
      text(reply, 'current_permission_mode') ??
      (record.permissionMode || undefined)
  )
  assign(status, 'account', Object.keys(account).length > 0 ? account : undefined)
  assign(status, 'orcaAccount', input.orcaAccount)
  assign(status, 'cwd', text(init, 'cwd') ?? live?.cwd ?? record.launchDirectory)
  assign(status, 'additionalDirectories', directories(init?.additional_directories))
  assign(status, 'outputStyle', text(init, 'output_style'))
  assign(status, 'claudeSessionId', text(init, 'session_id') ?? live?.providerSessionId)
  assign(status, 'configDir', live?.configDir)
  assign(status, 'mcpServers', mcpServers(init?.mcp_servers))
  return status
}

/** The live facts of a chat's Claude, waiting briefly for a process still starting. */
export async function liveClaudeChatStatusFacts(
  session: ClaudeChatStatusSession | undefined,
  waitMs = CLAUDE_STATUS_FACTS_WAIT_MS
): Promise<ClaudeChatStatusInput['live']> {
  if (!session) {
    return undefined
  }
  const facts = session.initialization.facts
    ? await Promise.race([
        session.initialization.facts.catch(() => undefined),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), waitMs))
      ])
    : undefined
  return {
    providerSessionId: session.providerSessionId,
    cwd: session.initialization.cwd,
    configDir: session.initialization.claudeConfigDir,
    initialization: facts?.initialization,
    init: facts?.init?.message
  }
}

function mcpSummary(servers: readonly OverhedgeClaudeStatusMcpServer[]): string {
  const counts = new Map<string, number>()
  for (const server of servers) {
    counts.set(server.status, (counts.get(server.status) ?? 0) + 1)
  }
  return [...counts].map(([status, count]) => `${count} ${status}`).join(', ')
}

/** The row a `/status` gets where no panel opens (the phone, an older desktop). Rows stay in the
 *  transcript (and may be mirrored), so it leaves out the account email and the Orca account. */
export function claudeChatStatusLine(status: OverhedgeClaudeStatus): string {
  const parts = [
    status.running
      ? `Claude Code ${status.version ?? '(version unknown)'}`
      : "Claude isn't running in this chat (it starts with the next message)",
    (status.model ?? status.chosenModel)
      ? `model ${status.model ?? status.chosenModel}`
      : undefined,
    status.effort ? `effort ${status.effort}` : undefined,
    status.fastMode ? 'Fast mode on' : undefined,
    status.permissionMode ? `mode ${status.permissionMode}` : undefined,
    status.account?.plan ? `plan ${status.account.plan}` : undefined,
    status.cwd ? `folder ${status.cwd}` : undefined,
    status.mcpServers?.length
      ? `MCP ${mcpSummary(status.mcpServers)}`
      : status.running
        ? 'no MCP servers'
        : undefined,
    status.claudeSessionId ? `session ${status.claudeSessionId}` : undefined
  ]
  return `${parts.filter((part) => part !== undefined).join(' \u00b7 ')}. On the desktop, /status opens the full panel.`
}
