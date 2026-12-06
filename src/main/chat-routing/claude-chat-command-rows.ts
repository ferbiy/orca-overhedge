// Overhedge: a Claude chat's `/` menu as Orca serves it to every client (desktop and phone read
// the same catalog): internal entry points are left out, and Claude Code's useful terminal-only
// commands are listed as "Not in chat: <where it is in Orca>". Picking one sends it, and
// claude-chat-command-guard.ts answers with the full pointer. A name the session itself reports
// keeps its own row (the drift guard), so a command a newer Claude Code runs headless shows as is.
import type { AgentSessionSlashCommand } from '../../shared/agent-session/agent-session-wire'
import {
  CLAUDE_HIDDEN_CATALOG_COMMANDS,
  CLAUDE_TUI_ONLY_COMMANDS,
  NOT_IN_CHAT_PREFIX
} from '../../shared/chat-routing/claude-chat-commands'

const NOT_IN_CHAT_ROWS: readonly AgentSessionSlashCommand[] = CLAUDE_TUI_ONLY_COMMANDS.flatMap(
  (entry) =>
    entry.menu
      ? [
          {
            name: entry.name,
            kind: 'command' as const,
            description: NOT_IN_CHAT_PREFIX + entry.menu
          }
        ]
      : []
)

// Same catalog in, same array out, so readers that compare by identity see no change.
const served = new WeakMap<readonly AgentSessionSlashCommand[], AgentSessionSlashCommand[]>()

/** Unknown catalogs stay unknown, so clients keep their own fallback; other agents are untouched. */
export function withClaudeChatCommandRows(
  provider: string | undefined,
  commands: AgentSessionSlashCommand[] | undefined
): AgentSessionSlashCommand[] | undefined {
  if (commands === undefined || provider !== 'claude') {
    return commands
  }
  const known = served.get(commands)
  if (known) {
    return known
  }
  const kept = commands.filter((command) => !CLAUDE_HIDDEN_CATALOG_COMMANDS.has(command.name))
  const names = new Set(kept.map((command) => command.name.toLowerCase()))
  const result = [...kept, ...NOT_IN_CHAT_ROWS.filter((row) => !names.has(row.name))]
  served.set(commands, result)
  return result
}
