// Overhedge: what `/help` lists for a Claude chat, grouped: the commands Orca runs itself, Claude
// Code's own commands this chat can run, the user's and plugins' commands, skills, and Claude Code's
// terminal-only commands with where each lives in Orca. Built from the session's own catalog (as
// the host serves it, with Orca's rows), so the desktop panel and the phone's text line agree.
import type { AgentSessionSlashCommand } from '../agent-session/agent-session-wire'
import {
  CLAUDE_HIDDEN_CATALOG_COMMANDS,
  CLAUDE_TUI_ONLY_COMMANDS,
  findClaudeTuiOnlyCommand,
  isNotInChatRow
} from './claude-chat-commands'

export type ClaudeHelpGroup = 'orca' | 'claude' | 'custom' | 'skill' | 'terminal'

/** A catalog row as `/help` reads it (an `AgentSessionSlashCommand`, or less). */
export type ClaudeHelpCatalogRow = Pick<
  AgentSessionSlashCommand,
  'name' | 'description' | 'argumentHint' | 'builtin'
> & { kind?: AgentSessionSlashCommand['kind'] }

export type ClaudeHelpEntry = {
  name: string
  group: ClaudeHelpGroup
  description?: string
  argumentHint?: string
}

export const CLAUDE_HELP_GROUP_ORDER: readonly ClaudeHelpGroup[] = [
  'orca',
  'claude',
  'custom',
  'skill',
  'terminal'
]

/** Commands Orca runs itself in a Claude chat (some only where the chat offers them). */
export const ORCA_CHAT_COMMANDS: readonly {
  name: string
  description: string
  argumentHint?: string
}[] = [
  { name: 'model', description: 'Choose the model', argumentHint: '[model]' },
  { name: 'effort', description: 'Choose reasoning effort', argumentHint: '[level|status]' },
  { name: 'fast', description: 'Turn Fast mode on or off', argumentHint: '[on|off]' },
  { name: 'plan', description: 'Switch to Plan mode' },
  { name: 'clear', description: 'Start over with empty context; the old messages stay above' },
  {
    name: 'compact',
    description: 'Summarize the conversation to free up context',
    argumentHint: '[instructions]'
  },
  { name: 'mcp', description: "Manage this chat's MCP servers" },
  { name: 'status', description: "Show this chat's Claude version, model, account and folder" },
  { name: 'help', description: 'Show every command this chat can run' },
  { name: 'memory', description: 'Show the CLAUDE.md files and auto memory Claude reads here' },
  { name: 'hooks', description: 'Show the hooks Claude runs here, by event' },
  {
    name: 'add-dir',
    description: 'Let Claude read and edit another folder in this chat',
    argumentHint: '[full path]'
  },
  {
    name: 'export',
    description: 'Copy or save this conversation as a text file',
    argumentHint: '[file name]'
  },
  { name: 'resume', description: 'Open Session History', argumentHint: '[search]' },
  { name: 'fork', description: 'Fork this chat from its latest response' },
  { name: 'branch', description: 'Fork this chat (Claude Code spelling of /fork)' },
  { name: 'rewind', description: 'Rewind to your latest message that offers it' },
  { name: 'btw', description: 'Ask a side question in a side chat', argumentHint: '[question]' },
  { name: 'usage', description: "Show this chat account's usage" },
  {
    name: 'rename',
    description: 'Rename this chat; without a name, Orca names it',
    argumentHint: '[name]'
  },
  { name: 'rc', description: 'Remote Control for this chat', argumentHint: '[on|off|status]' },
  {
    name: 'orca-account',
    description: "Show or pin this chat's Claude account",
    argumentHint: '[account|auto]'
  },
  {
    name: 'orca-migrate',
    description: 'Move this chat, and its workers, to another account',
    argumentHint: '<account|auto> [--with-workers]'
  }
]

/** Catalog names that are Orca's under another spelling. */
const ORCA_ALIASES = new Set(['remote-control', 'side'])

function byName(left: ClaudeHelpEntry, right: ClaudeHelpEntry): number {
  return left.name.localeCompare(right.name)
}

/** Every entry once, Orca's own first; a catalog name the session itself reports (drift guard)
 *  is listed as the session's, never as terminal-only. */
export function claudeHelpEntries(
  catalog: readonly ClaudeHelpCatalogRow[] | undefined
): ClaudeHelpEntry[] {
  // Drift guard: a panel command the session itself reports (the user's own /memory, or a newer
  // Claude Code running it) is the session's, so it is listed from the catalog below.
  const sessionOwned = new Set(
    (catalog ?? []).filter((row) => !isNotInChatRow(row)).map((row) => row.name)
  )
  const orca = ORCA_CHAT_COMMANDS.filter(
    (command) => !(sessionOwned.has(command.name) && findClaudeTuiOnlyCommand(command.name)?.panel)
  )
  const entries: ClaudeHelpEntry[] = orca.map((command) => ({ ...command, group: 'orca' }))
  const seen = new Set(orca.map((command) => command.name))
  for (const row of catalog ?? []) {
    const name = row.name
    if (seen.has(name) || ORCA_ALIASES.has(name) || CLAUDE_HIDDEN_CATALOG_COMMANDS.has(name)) {
      continue
    }
    seen.add(name)
    if (isNotInChatRow(row)) {
      continue // Orca's own row for a terminal-only command; listed below with its full pointer.
    }
    entries.push({
      name,
      group: row.kind === 'skill' ? 'skill' : row.builtin ? 'claude' : 'custom',
      ...(row.description ? { description: row.description } : {}),
      ...(row.argumentHint ? { argumentHint: row.argumentHint } : {})
    })
  }
  const offered = new Set(entries.map((entry) => entry.name))
  for (const command of CLAUDE_TUI_ONLY_COMMANDS) {
    if (!offered.has(command.name) && !command.panel) {
      entries.push({
        name: command.name,
        group: 'terminal',
        description:
          command.destination ?? "Open a terminal in this chat's folder and run claude there."
      })
    }
  }
  return CLAUDE_HELP_GROUP_ORDER.flatMap((group) => {
    const members = entries.filter((entry) => entry.group === group)
    // Orca's own keep their curated order; the rest read alphabetically.
    return group === 'orca' ? members : members.sort(byName)
  })
}

/** Case-insensitive match on name and description; empty shows everything. */
export function filterClaudeHelpEntries(
  entries: readonly ClaudeHelpEntry[],
  query: string
): ClaudeHelpEntry[] {
  const needle = query.trim().toLowerCase().replace(/^\//u, '')
  if (needle === '') {
    return [...entries]
  }
  return entries.filter(
    (entry) =>
      entry.name.toLowerCase().includes(needle) ||
      entry.description?.toLowerCase().includes(needle) === true
  )
}

const MAX_LISTED = 40

function names(entries: readonly ClaudeHelpEntry[]): string {
  const shown = entries.slice(0, MAX_LISTED).map((entry) => `/${entry.name}`)
  const more = entries.length - shown.length
  return more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ')
}

/** The row a `/help` gets where no panel opens (the phone, an older desktop). */
export function claudeHelpLine(entries: readonly ClaudeHelpEntry[]): string {
  const of = (group: ClaudeHelpGroup) => entries.filter((entry) => entry.group === group)
  const skills = of('skill').length
  const parts = [
    `Orca: ${names(of('orca'))}`,
    of('claude').length ? `Claude Code: ${names(of('claude'))}` : undefined,
    of('custom').length ? `Yours and plugins': ${names(of('custom'))}` : undefined,
    skills ? `${skills} skills (type / to list them)` : undefined,
    of('terminal').length ? `Terminal only: ${names(of('terminal'))}` : undefined
  ]
  return `${parts.filter((part) => part !== undefined).join('. ')}. On the desktop, /help opens the full list with descriptions.`
}
