import { describe, expect, it } from 'vitest'
import {
  claudeHooksIn,
  claudeHooksLine,
  claudeHooksSources,
  managedClaudeSettingsPath,
  readClaudeHooksFiles,
  type ClaudeHooksRead
} from './claude-chat-hooks'
import { CLAUDE_CHAT_HOOKS_ONLY_CLAUDE, readClaudeChatHooks } from './claude-chat-hooks-rpc'

const userSettings = JSON.stringify({
  hooks: {
    PreToolUse: [
      { matcher: 'Bash', hooks: [{ type: 'command', command: 'guard.sh', timeout: 10 }] }
    ],
    Stop: [{ hooks: [{ type: 'command', command: 'notify.sh' }, 'junk'] }]
  }
})

function fakeRead(files: Record<string, string>): ClaudeHooksRead & { reads: string[] } {
  const reads: string[] = []
  const read = async (path: string): Promise<string | null> => {
    reads.push(path)
    return path in files ? files[path] : null
  }
  return Object.assign(read, { reads })
}

describe('claudeHooksSources', () => {
  it('lists managed, account, project, local and plugin hooks files', () => {
    expect(
      claudeHooksSources({
        cwd: '/w/app',
        configDir: '/h/.claude',
        plugins: [{ name: 'codex', path: '/h/.claude/plugins/codex' }],
        platform: 'linux'
      }).map(({ scope, path }) => `${scope} ${path}`)
    ).toEqual([
      'managed /etc/claude-code/managed-settings.json',
      'user /h/.claude/settings.json',
      'project /w/app/.claude/settings.json',
      'local /w/app/.claude/settings.local.json',
      'plugin /h/.claude/plugins/codex/hooks/hooks.json'
    ])
    expect(managedClaudeSettingsPath('darwin')).toBe(
      '/Library/Application Support/ClaudeCode/managed-settings.json'
    )
  })
})

describe('claudeHooksIn', () => {
  it('reads every hook with its event, matcher, type, command and timeout', () => {
    expect(
      claudeHooksIn(JSON.parse(userSettings), { scope: 'user', path: '/h/.claude/settings.json' })
    ).toEqual([
      {
        event: 'PreToolUse',
        matcher: 'Bash',
        type: 'command',
        detail: 'guard.sh',
        timeout: 10,
        scope: 'user',
        path: '/h/.claude/settings.json'
      },
      {
        event: 'Stop',
        type: 'command',
        detail: 'notify.sh',
        scope: 'user',
        path: '/h/.claude/settings.json'
      }
    ])
  })

  it('ignores files without hooks', () => {
    expect(claudeHooksIn({ model: 'opus' }, { scope: 'user', path: '/x' })).toEqual([])
    expect(claudeHooksIn('nonsense', { scope: 'user', path: '/x' })).toEqual([])
  })
})

describe('readClaudeHooksFiles', () => {
  it('collects hooks, flags disableAllHooks and unreadable files, and skips absent plugins', async () => {
    const result = await readClaudeHooksFiles(
      {
        sessionId: 'c',
        cwd: '/w/app',
        configDir: '/h/.claude',
        plugins: [
          { name: 'with-hooks', path: '/p/a' },
          { name: 'without', path: '/p/b' }
        ],
        platform: 'linux'
      },
      fakeRead({
        '/h/.claude/settings.json': userSettings,
        '/w/app/.claude/settings.local.json': '{ not json',
        '/w/app/.claude/settings.json': JSON.stringify({ disableAllHooks: true }),
        '/p/a/hooks/hooks.json': JSON.stringify({
          hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'hello' }] }] }
        })
      })
    )
    expect(
      result.hooks.map((hook) => `${hook.event}:${hook.detail}:${hook.plugin ?? '-'}`)
    ).toEqual(['PreToolUse:guard.sh:-', 'Stop:notify.sh:-', 'SessionStart:hello:with-hooks'])
    expect(result.allDisabled).toBe(true)
    expect(result.sources.map((source) => [source.scope, source.exists, source.count])).toEqual([
      ['managed', false, 0],
      ['user', true, 2],
      ['project', true, 0],
      ['local', true, 0],
      ['plugin', true, 1]
    ])
    expect(result.sources.find((source) => source.scope === 'local')?.error).toBeTruthy()
    expect(result.sources.find((source) => source.scope === 'project')?.disablesAll).toBe(true)
  })

  it('says it in one line where no panel opens', () => {
    expect(
      claudeHooksLine({
        sessionId: 'c',
        sources: [{ scope: 'user', path: '/h/s.json', exists: true, count: 2 }],
        hooks: [
          { event: 'Stop', type: 'command', scope: 'user', path: '/h/s.json' },
          { event: 'Stop', type: 'command', scope: 'user', path: '/h/s.json' }
        ]
      })
    ).toBe(
      'Hooks Claude runs here: 2 (Stop 2), from /h/s.json. On the desktop, /hooks lists each one.'
    )
    expect(claudeHooksLine({ sessionId: 'c', sources: [], hooks: [] })).toMatch(
      /^Claude runs no hooks/
    )
  })
})

describe('readClaudeChatHooks', () => {
  const host = (record: unknown) => ({ deps: { store: { getRecord: () => record } } })

  it('answers for Claude chats only', async () => {
    // @ts-expect-error -- a minimal host: only the record store is read.
    await expect(readClaudeChatHooks(host({ provider: 'codex' }), 'c')).rejects.toThrow(
      CLAUDE_CHAT_HOOKS_ONLY_CLAUDE
    )
  })

  it("reads a resting chat's settings files without writing", async () => {
    const read = fakeRead({ '/acct/settings.json': userSettings })
    const result = await readClaudeChatHooks(
      // @ts-expect-error -- a minimal host: only the record store is read.
      host({ provider: 'claude', launchDirectory: '/w/app', accountHome: { path: '/acct' } }),
      'c',
      read
    )
    expect(result.hooks).toHaveLength(2)
    expect(read.reads).toContain('/w/app/.claude/settings.local.json')
  })
})
