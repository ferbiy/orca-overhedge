// Overhedge: Claude Code built-ins that only work in its terminal screen (TUI), and what Orca
// says instead when one is typed in a Claude chat. In an SDK (stream-json) session Claude Code
// answers each of them with "/<name> isn't available in this environment." and leaves them out of
// the session's `slash_commands`; the list below was probed live on Claude Code 2.1.333 (see
// decisions/slash-commands/research.md). Orca answers them itself with a row that says where the
// same thing lives in Orca, and lists the useful ones in the `/` menu as "Not in chat: ...".
// Drift guard: a name the running session reports in its own catalog (a newer Claude Code made it
// headless, or the user has a custom command of that name) is never intercepted.

export type ClaudeTuiOnlyCommand = {
  name: string
  aliases?: readonly string[]
  /** Where the same thing lives in Orca; null when there is nothing to point at. */
  destination: string | null
  /** Listed in the `/` menu with this short pointer, as "Not in chat: <menu>". */
  menu?: string
  /** Orca has its own panel for it (Option B): the desktop opens the panel, and the `/` menu shows
   *  this description instead of "Not in chat". */
  panel?: string
}

const NO_ORCA_EQUIVALENT = null

export const CLAUDE_TUI_ONLY_COMMANDS: readonly ClaudeTuiOnlyCommand[] = [
  {
    name: 'help',
    destination:
      'Type / to browse every command this chat can run; the ones that only work in a terminal are marked "Not in chat".',
    menu: 'type / to browse commands',
    panel: 'Show every command this chat can run'
  },
  {
    name: 'status',
    destination:
      "The chat header shows this chat's model, account and Remote Control, and Settings > Accounts shows the Claude accounts.",
    menu: 'see the chat header and Settings > Accounts',
    panel: "Show this chat's Claude version, model, account, folder and MCP servers"
  },
  {
    name: 'permissions',
    destination:
      'Choose the permission mode in the mode picker under the message box, and allow or deny each tool call on its card. Saved rules live in the permissions section of .claude/settings.json.',
    menu: 'mode picker and approval cards'
  },
  {
    name: 'hooks',
    destination:
      'Hooks live in the hooks section of your Claude Code settings.json files (~/.claude/settings.json, .claude/settings.json); on the desktop /hooks lists them.',
    menu: 'edit the hooks in settings.json',
    panel: 'Show the hooks Claude runs here, by event'
  },
  {
    name: 'memory',
    destination:
      "Open CLAUDE.md (in this workspace, or ~/.claude/CLAUDE.md) in Orca's editor, or ask Claude to update it.",
    menu: "edit CLAUDE.md in Orca's editor",
    panel: 'Show the CLAUDE.md files and auto memory Claude reads here'
  },
  {
    name: 'export',
    destination:
      "Send /export <file name> to save this conversation as a text file in the chat's folder; on the desktop /export opens Copy and Save.",
    menu: 'Copy on a reply, or /resume',
    panel: 'Copy or save this conversation as a text file'
  },
  {
    name: 'rewind',
    aliases: ['checkpoint', 'undo'],
    destination: 'Hover one of your messages and choose Rewind to here.',
    menu: 'Rewind to here on your message'
  },
  {
    name: 'tasks',
    aliases: ['bashes'],
    destination:
      "Claude's background work shows in the chat while it runs; the Stop button stops it.",
    menu: 'background work shows in the chat'
  },
  {
    name: 'add-dir',
    destination:
      'Send /add-dir <full path> to let Claude read and edit that folder in this chat; on the desktop /add-dir opens the list.',
    menu: 'open the folder as a workspace',
    panel: 'Let Claude read and edit another folder in this chat'
  },
  {
    name: 'branch',
    destination: 'Use /fork: Orca forks this chat from its latest response into a new chat.',
    menu: 'use /fork'
  },
  {
    name: 'diff',
    destination: "Open Source Control in Orca's sidebar to review the changes in this workspace.",
    menu: 'Source Control in the sidebar'
  },
  {
    name: 'copy',
    destination: 'Hover a reply and use its Copy button.',
    menu: 'Copy on a reply'
  },
  {
    name: 'plugin',
    destination:
      'Run claude plugin list, install, enable or disable in a terminal, then send /reload-plugins here.',
    menu: 'claude plugin in a terminal, then /reload-plugins'
  },
  {
    name: 'skills',
    destination: 'Skills are listed in the / menu under Skills; pick one to use it.',
    menu: 'see Skills in this menu'
  },
  {
    name: 'login',
    destination:
      'Sign in and switch Claude accounts in Settings > Accounts; /orca-account pins this chat to one of them.',
    menu: 'Settings > Accounts'
  },
  {
    name: 'logout',
    destination:
      'Sign out and switch Claude accounts in Settings > Accounts; /orca-account pins this chat to one of them.'
  },
  { name: 'resume', destination: 'Use /resume from the / menu: it opens Session History.' },
  { name: 'fork', destination: 'Use Fork on a reply, or /fork from the / menu.' },
  { name: 'btw', destination: 'Use /btw from the / menu: it opens a side chat.' },
  { name: 'plan', destination: 'Switch to Plan in the mode picker under the message box.' },
  { name: 'exit', aliases: ['quit'], destination: 'Close the chat tab to end this chat.' },
  { name: 'stop', destination: "Use the Stop button to stop Claude's turn." },
  {
    name: 'rate-limit-options',
    destination:
      "When a usage limit stops Claude, Orca's notice in the chat offers the choices; /usage shows this account's usage."
  },
  { name: 'theme', destination: "Orca's look is set in Orca's Settings > Appearance." },
  {
    name: 'cd',
    destination: 'Open the other folder as its own workspace and start a chat there.'
  },
  {
    name: 'release-notes',
    destination: 'Read the changelog at code.claude.com/docs/en/changelog.'
  },
  { name: 'access', destination: NO_ORCA_EQUIVALENT },
  { name: 'artifacts', destination: NO_ORCA_EQUIVALENT },
  { name: 'autofix-pr', destination: NO_ORCA_EQUIVALENT },
  { name: 'background', destination: NO_ORCA_EQUIVALENT },
  { name: 'bug', destination: NO_ORCA_EQUIVALENT },
  { name: 'feedback', destination: NO_ORCA_EQUIVALENT },
  { name: 'chrome', destination: NO_ORCA_EQUIVALENT },
  { name: 'design-login', destination: NO_ORCA_EQUIVALENT },
  { name: 'desktop', destination: NO_ORCA_EQUIVALENT },
  { name: 'ide', destination: NO_ORCA_EQUIVALENT },
  { name: 'install-github-app', destination: NO_ORCA_EQUIVALENT },
  { name: 'install-slack-app', destination: NO_ORCA_EQUIVALENT },
  { name: 'keybindings', destination: NO_ORCA_EQUIVALENT },
  { name: 'mobile', aliases: ['ios', 'android'], destination: NO_ORCA_EQUIVALENT },
  { name: 'passes', destination: NO_ORCA_EQUIVALENT },
  { name: 'powerup', destination: NO_ORCA_EQUIVALENT },
  { name: 'privacy-settings', destination: NO_ORCA_EQUIVALENT },
  { name: 'radio', destination: NO_ORCA_EQUIVALENT },
  { name: 'remote-env', destination: NO_ORCA_EQUIVALENT },
  { name: 'restart', destination: NO_ORCA_EQUIVALENT },
  { name: 'sandbox', destination: NO_ORCA_EQUIVALENT },
  { name: 'scroll-speed', destination: NO_ORCA_EQUIVALENT },
  { name: 'setup-bedrock', destination: NO_ORCA_EQUIVALENT },
  { name: 'setup-vertex', destination: NO_ORCA_EQUIVALENT },
  { name: 'statusline', destination: NO_ORCA_EQUIVALENT },
  { name: 'stickers', destination: NO_ORCA_EQUIVALENT },
  { name: 'subtask', destination: NO_ORCA_EQUIVALENT },
  { name: 'teleport', aliases: ['tp'], destination: NO_ORCA_EQUIVALENT },
  { name: 'terminal-setup', destination: NO_ORCA_EQUIVALENT },
  { name: 'tui', destination: NO_ORCA_EQUIVALENT },
  { name: 'upgrade', destination: NO_ORCA_EQUIVALENT },
  { name: 'vim', destination: NO_ORCA_EQUIVALENT },
  { name: 'voice', destination: NO_ORCA_EQUIVALENT },
  { name: 'web-setup', destination: NO_ORCA_EQUIVALENT },
  { name: 'workflows', destination: NO_ORCA_EQUIVALENT }
]

/** Catalog rows a Claude chat's `/` menu leaves out: internal entry points and a debug dump. */
export const CLAUDE_HIDDEN_CATALOG_COMMANDS: ReadonlySet<string> = new Set([
  '__remote-workflow',
  'workflow-launch-exec',
  'heapdump'
])

/** Every "Not in chat" menu row's description starts with this. */
export const NOT_IN_CHAT_PREFIX = 'Not in chat: '

const BY_NAME = new Map(
  CLAUDE_TUI_ONLY_COMMANDS.flatMap((entry) =>
    [entry.name, ...(entry.aliases ?? [])].map((name) => [name, entry] as const)
  )
)

export function findClaudeTuiOnlyCommand(name: string): ClaudeTuiOnlyCommand | undefined {
  return BY_NAME.get(name.toLowerCase())
}

/** A whole message that is one slash command: `/<name>` and what follows it. */
export function parseChatSlashCommand(text: string): { name: string; argument: string } | null {
  const match = /^\/([^\s/]+)(?:\s+([\s\S]*))?$/u.exec(text.trim())
  return match ? { name: match[1].toLowerCase(), argument: (match[2] ?? '').trim() } : null
}

/** The menu row Orca adds for a listed TUI-only command. */
const PANEL_DESCRIPTIONS: ReadonlySet<string> = new Set(
  CLAUDE_TUI_ONLY_COMMANDS.flatMap((entry) => (entry.panel ? [entry.panel] : []))
)

/** A menu row Orca adds for a listed TUI-only command ("Not in chat", or its panel's row). */
export function isNotInChatRow(row: { description?: string }): boolean {
  return (
    row.description?.startsWith(NOT_IN_CHAT_PREFIX) === true ||
    (row.description !== undefined && PANEL_DESCRIPTIONS.has(row.description))
  )
}

/** The `/` menu description Orca gives a listed TUI-only command. */
export function claudeTuiOnlyMenuDescription(entry: ClaudeTuiOnlyCommand): string | undefined {
  return entry.panel ?? (entry.menu ? NOT_IN_CHAT_PREFIX + entry.menu : undefined)
}

/** Drift guard: intercept only a known TUI-only command the session's own catalog lacks. An
 *  unknown catalog (no read yet) leaves the table in charge. Orca's own menu rows don't count. */
export function claudeTuiOnlyCommandToIntercept(
  name: string,
  catalog: readonly { name: string; description?: string }[] | undefined
): ClaudeTuiOnlyCommand | undefined {
  const entry = findClaudeTuiOnlyCommand(name)
  if (!entry) {
    return undefined
  }
  const lower = name.toLowerCase()
  const offered = catalog?.some((row) => row.name.toLowerCase() === lower && !isNotInChatRow(row))
  return offered ? undefined : entry
}

export function claudeTuiOnlyNotice(typed: string, entry: ClaudeTuiOnlyCommand): string {
  const where =
    entry.destination ?? "To use it, open a terminal in this chat's folder and run claude there."
  return `/${typed} only works in Claude Code's terminal screen, so this chat can't run it. ${where} Nothing was sent to Claude.`
}

// ---- Settings guard: commands that write the account's global Claude Code settings ----

/** How long a repeated settings command counts as the confirmation of the first. */
export const SETTINGS_CONFIRM_WINDOW_MS = 2 * 60 * 1000

/** `/config key=value ...` and `/autocompact <value>` save to the account's settings.json; the bare
 *  forms only print, so they pass. */
export function writesClaudeUserSettings(command: { name: string; argument: string }): boolean {
  if (command.name === 'config') {
    return command.argument.includes('=')
  }
  return command.name === 'autocompact' && command.argument !== ''
}

export function claudeSettingsGuardNotice(text: string): string {
  return `${text.trim()} would change Claude Code's settings for this whole Claude account (settings.json in its config folder on this computer), not just this chat: every Claude chat and terminal that uses the account picks it up. Nothing was sent to Claude. To do it on purpose, send the same command again within 2 minutes. To change this chat only, use the pickers under the message box.`
}

/** The same command typed again: whitespace and case of the name do not matter. */
export function settingsCommandKey(command: { name: string; argument: string }): string {
  return `${command.name} ${command.argument.replace(/\s+/gu, ' ')}`
}

// ---- Composer: Claude CLI spellings Orca maps onto its own commands ----

/** What the composer's dispatch returns; `handled: false` sends the text to the agent. */
type ComposerOutcome = { handled: boolean; accepted: boolean; error: string | null }

/** `/clear <name>` names the previous conversation in the CLI's picker; Orca keeps the earlier
 *  conversation in this chat's history, so the name has no use and the clear runs (`redispatch`
 *  with `/clear`). `/effort status` only reads, so it goes to Claude, which prints the effort it
 *  runs at. Null for every other message, which the composer handles as before. */
export function overhedgeClaudeComposerCommand<Outcome extends ComposerOutcome>(
  text: string,
  agent: string | undefined,
  redispatch: (text: string) => Promise<Outcome>
): Promise<Outcome> | ComposerOutcome | null {
  if (agent !== 'claude') {
    return null
  }
  const command = parseChatSlashCommand(text)
  if (!command || /[\r\n]/u.test(command.argument)) {
    return null
  }
  if (command.name === 'clear' && command.argument !== '') {
    return redispatch('/clear')
  }
  if (command.name === 'effort' && command.argument.toLowerCase() === 'status') {
    return { handled: false, accepted: false, error: null }
  }
  return null
}

// ---- Desktop composer: CLI commands that open Orca's own feature ----

/** Marks each user message's "Rewind to here" button, so `/rewind` can open the latest one. */
export const OVERHEDGE_REWIND_ACTION_ATTRIBUTE = 'data-overhedge-rewind'

export type OverhedgeClaudeChatAlias =
  | { kind: 'fork' }
  | { kind: 'fork-with-text' }
  | { kind: 'rewind' }
  | { kind: 'panel'; panel: string; argument?: string }

/** `/branch` is Orca's fork (which takes no name); `/rewind`, `/checkpoint` and `/undo` open the
 *  latest message's rewind; a command Orca has a panel for (`/status`) opens it. Null for every
 *  other draft. */
export function overhedgeClaudeChatAlias(draft: string): OverhedgeClaudeChatAlias | null {
  const command = parseChatSlashCommand(draft)
  if (!command) {
    return null
  }
  if (command.name === 'branch') {
    return command.argument === '' ? { kind: 'fork' } : { kind: 'fork-with-text' }
  }
  const entry = findClaudeTuiOnlyCommand(command.name)
  if (entry?.name === 'rewind') {
    return { kind: 'rewind' }
  }
  if (!entry?.panel) {
    return null
  }
  return command.argument
    ? { kind: 'panel', panel: entry.name, argument: command.argument }
    : { kind: 'panel', panel: entry.name }
}

type RewindButton = {
  getAttribute: (name: string) => string | null
  click: () => void
}

/** The last "Rewind to here" in a chat pane: the latest message that offers rewind. */
export function latestRewindAction(root: {
  querySelectorAll: (selector: string) => ArrayLike<RewindButton>
}): RewindButton | null {
  const buttons = root.querySelectorAll(`[${OVERHEDGE_REWIND_ACTION_ATTRIBUTE}]`)
  return Array.from(buttons).at(-1) ?? null
}
