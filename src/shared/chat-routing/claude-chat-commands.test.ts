import { describe, expect, it, vi } from 'vitest'
import {
  claudeTuiOnlyMenuDescription,
  isNotInChatRow,
  CLAUDE_HIDDEN_CATALOG_COMMANDS,
  CLAUDE_TUI_ONLY_COMMANDS,
  NOT_IN_CHAT_PREFIX,
  claudeSettingsGuardNotice,
  claudeTuiOnlyCommandToIntercept,
  claudeTuiOnlyNotice,
  findClaudeTuiOnlyCommand,
  latestRewindAction,
  overhedgeClaudeChatAlias,
  overhedgeClaudeComposerCommand,
  parseChatSlashCommand,
  settingsCommandKey,
  writesClaudeUserSettings
} from './claude-chat-commands'

// Built-ins Claude Code 2.1.333 runs in an SDK session (its `initialize` catalog, `builtin: true`),
// plus the ones Orca or the fork answer before the table is consulted.
const HEADLESS_OR_ORCA_OWNED = [
  'advisor',
  'agents',
  'autocompact',
  'clear',
  'color',
  'compact',
  'config',
  'context',
  'effort',
  'fast',
  'focus',
  'goal',
  'heapdump',
  'init',
  'mcp',
  'model',
  'output-style',
  'rename',
  'usage',
  'cost',
  'stats',
  'remote-control',
  'rc',
  'orca-account',
  'orca-migrate',
  'orca-chat'
]

describe('the terminal-only table', () => {
  it('names each command and alias once', () => {
    const names = CLAUDE_TUI_ONLY_COMMANDS.flatMap((entry) => [
      entry.name,
      ...(entry.aliases ?? [])
    ])
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) {
      expect(name).toMatch(/^[a-z][a-z-]*$/)
    }
  })

  it('never claims a command the SDK session runs or Orca answers first', () => {
    for (const name of HEADLESS_OR_ORCA_OWNED) {
      expect(findClaudeTuiOnlyCommand(name), name).toBeUndefined()
    }
  })

  it('covers the commands the research probe found terminal-only', () => {
    for (const name of [
      'help',
      'status',
      'permissions',
      'hooks',
      'memory',
      'export',
      'rewind',
      'add-dir',
      'plugin',
      'skills',
      'login',
      'theme',
      'vim'
    ]) {
      expect(findClaudeTuiOnlyCommand(name), name).toBeDefined()
    }
  })

  it('finds aliases and ignores case', () => {
    expect(findClaudeTuiOnlyCommand('UNDO')?.name).toBe('rewind')
    expect(findClaudeTuiOnlyCommand('quit')?.name).toBe('exit')
    expect(findClaudeTuiOnlyCommand('bashes')?.name).toBe('tasks')
  })

  it('keeps every menu pointer short enough for a catalog row', () => {
    const listed = CLAUDE_TUI_ONLY_COMMANDS.filter((entry) => entry.menu)
    expect(listed.length).toBeGreaterThanOrEqual(10)
    for (const entry of listed) {
      expect((NOT_IN_CHAT_PREFIX + entry.menu).length).toBeLessThanOrEqual(200)
      expect(entry.destination).not.toBeNull()
    }
  })

  it('hides internal entry points and the heap dump', () => {
    expect([...CLAUDE_HIDDEN_CATALOG_COMMANDS].sort()).toEqual([
      '__remote-workflow',
      'heapdump',
      'workflow-launch-exec'
    ])
  })
})

describe('parseChatSlashCommand', () => {
  it('reads a whole-message command and its argument', () => {
    expect(parseChatSlashCommand('  /Permissions  ')).toEqual({ name: 'permissions', argument: '' })
    expect(parseChatSlashCommand('/config verbose=true  theme=dark')).toEqual({
      name: 'config',
      argument: 'verbose=true  theme=dark'
    })
  })

  it('ignores prose and paths', () => {
    expect(parseChatSlashCommand('please run /help')).toBeNull()
    expect(parseChatSlashCommand('/usr/bin/env')).toBeNull()
    expect(parseChatSlashCommand('/')).toBeNull()
  })
})

describe('drift guard', () => {
  it('intercepts a known terminal-only command the session does not report', () => {
    expect(claudeTuiOnlyCommandToIntercept('memory', [{ name: 'compact' }])?.name).toBe('memory')
  })

  it('leaves a name the session reports to Claude', () => {
    expect(claudeTuiOnlyCommandToIntercept('memory', [{ name: 'memory' }])).toBeUndefined()
  })

  it("does not count Orca's own Not in chat row as the session's", () => {
    expect(
      claudeTuiOnlyCommandToIntercept('memory', [
        { name: 'memory', description: `${NOT_IN_CHAT_PREFIX}edit CLAUDE.md` }
      ])?.name
    ).toBe('memory')
  })

  it('intercepts when the catalog is not known yet', () => {
    expect(claudeTuiOnlyCommandToIntercept('hooks', undefined)?.name).toBe('hooks')
  })

  it('never intercepts an unknown name', () => {
    expect(claudeTuiOnlyCommandToIntercept('my-command', undefined)).toBeUndefined()
  })
})

describe('claudeTuiOnlyNotice', () => {
  it('says where it lives in Orca and that nothing reached Claude', () => {
    const text = claudeTuiOnlyNotice('undo', findClaudeTuiOnlyCommand('undo')!)
    expect(text).toMatch(/^\/undo only works in Claude Code's terminal screen/)
    expect(text).toContain('Rewind to here')
    expect(text).toMatch(/Nothing was sent to Claude\.$/)
  })

  it('points to a terminal when Orca has nothing', () => {
    expect(claudeTuiOnlyNotice('vim', findClaudeTuiOnlyCommand('vim')!)).toContain(
      'run claude there'
    )
  })
})

describe('settings guard', () => {
  it('flags only the forms that save settings', () => {
    expect(writesClaudeUserSettings({ name: 'config', argument: 'verbose=true' })).toBe(true)
    expect(writesClaudeUserSettings({ name: 'config', argument: '' })).toBe(false)
    expect(writesClaudeUserSettings({ name: 'config', argument: 'verbose' })).toBe(false)
    expect(writesClaudeUserSettings({ name: 'autocompact', argument: '500k' })).toBe(true)
    expect(writesClaudeUserSettings({ name: 'autocompact', argument: '' })).toBe(false)
    expect(writesClaudeUserSettings({ name: 'model', argument: 'opus' })).toBe(false)
  })

  it('keys a repeat by name and words, not spacing', () => {
    expect(settingsCommandKey({ name: 'config', argument: 'a=1   b=2' })).toBe(
      settingsCommandKey({ name: 'config', argument: 'a=1 b=2' })
    )
  })

  it('explains the reach and how to confirm', () => {
    const text = claudeSettingsGuardNotice(' /config verbose=true ')
    expect(text).toMatch(/^\/config verbose=true would change Claude Code's settings/)
    expect(text).toContain('send the same command again within 2 minutes')
    expect(text).toContain('Nothing was sent to Claude')
  })
})

describe('overhedgeClaudeComposerCommand', () => {
  const redispatch = vi.fn(async (text: string) => ({
    handled: true,
    accepted: true,
    error: text
  }))

  it('runs /clear when a name follows it', async () => {
    await expect(
      overhedgeClaudeComposerCommand('/clear old work', 'claude', redispatch)
    ).resolves.toMatchObject({ error: '/clear' })
    expect(redispatch).toHaveBeenCalledWith('/clear')
  })

  it('sends /effort status to Claude', () => {
    expect(overhedgeClaudeComposerCommand('/effort Status', 'claude', redispatch)).toEqual({
      handled: false,
      accepted: false,
      error: null
    })
  })

  it('leaves everything else, and other agents, to the composer', () => {
    expect(overhedgeClaudeComposerCommand('/clear', 'claude', redispatch)).toBeNull()
    expect(overhedgeClaudeComposerCommand('/effort high', 'claude', redispatch)).toBeNull()
    expect(overhedgeClaudeComposerCommand('/clear name', 'codex', redispatch)).toBeNull()
    expect(overhedgeClaudeComposerCommand('/clear a\nb', 'claude', redispatch)).toBeNull()
  })
})

describe('overhedgeClaudeChatAlias', () => {
  it('maps /branch to fork and rewind spellings to rewind', () => {
    expect(overhedgeClaudeChatAlias('/branch')).toEqual({ kind: 'fork' })
    expect(overhedgeClaudeChatAlias('/branch idea')).toEqual({ kind: 'fork-with-text' })
    expect(overhedgeClaudeChatAlias('/rewind')).toEqual({ kind: 'rewind' })
    expect(overhedgeClaudeChatAlias('/checkpoint')).toEqual({ kind: 'rewind' })
    expect(overhedgeClaudeChatAlias('/undo')).toEqual({ kind: 'rewind' })
    expect(overhedgeClaudeChatAlias('/fork')).toBeNull()
    expect(overhedgeClaudeChatAlias('rewind')).toBeNull()
  })
})

describe('latestRewindAction', () => {
  it('picks the last marked button', () => {
    const button = (id: string) => ({ getAttribute: () => id, click: vi.fn() })
    const buttons = [button('a'), button('b')]
    const root = { querySelectorAll: vi.fn(() => buttons) }
    expect(latestRewindAction(root)).toBe(buttons[1])
    expect(root.querySelectorAll).toHaveBeenCalledWith('[data-overhedge-rewind]')
    expect(latestRewindAction({ querySelectorAll: () => [] })).toBeNull()
  })
})

describe('panels (Option B)', () => {
  it('opens /status as a panel and leaves the rest as before', () => {
    expect(overhedgeClaudeChatAlias('/status')).toEqual({ kind: 'panel', panel: 'status' })
    expect(overhedgeClaudeChatAlias('/help')).toEqual({ kind: 'panel', panel: 'help' })
    expect(overhedgeClaudeChatAlias('/memory')).toEqual({ kind: 'panel', panel: 'memory' })
    expect(overhedgeClaudeChatAlias('/add-dir  /w/docs ')).toEqual({
      kind: 'panel',
      panel: 'add-dir',
      argument: '/w/docs'
    })
    expect(overhedgeClaudeChatAlias('/hooks')).toEqual({ kind: 'panel', panel: 'hooks' })
    expect(overhedgeClaudeChatAlias('/export chat.txt')).toEqual({
      kind: 'panel',
      panel: 'export',
      argument: 'chat.txt'
    })
    expect(overhedgeClaudeChatAlias('/permissions')).toBeNull()
  })

  it("lists /status with its panel's description instead of Not in chat", () => {
    const status = findClaudeTuiOnlyCommand('status')!
    const description = claudeTuiOnlyMenuDescription(status)
    expect(description).not.toMatch(/^Not in chat/)
    expect(isNotInChatRow({ description })).toBe(true)
    expect(claudeTuiOnlyMenuDescription(findClaudeTuiOnlyCommand('permissions')!)).toMatch(
      /^Not in chat: /
    )
    expect(claudeTuiOnlyMenuDescription(findClaudeTuiOnlyCommand('vim')!)).toBeUndefined()
  })

  it('keeps the drift guard: a session row with the panel name passes through', () => {
    expect(claudeTuiOnlyCommandToIntercept('status', [{ name: 'status' }])).toBeUndefined()
  })
})
