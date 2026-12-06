import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  claudeChatStatusFrom,
  claudeChatStatusLine,
  liveClaudeChatStatusFacts
} from './claude-chat-status'
import {
  forgetClaudeChatStatusSessionsForTests,
  liveClaudeChatStatusSession,
  observeClaudeChatStatusSession
} from '../claude/chat-status/claude-chat-status-sessions'
import { CLAUDE_CHAT_STATUS_ONLY_CLAUDE, readClaudeChatStatus } from './claude-chat-status-rpc'

// The shapes Claude Code 2.1.333 sends (keys from a live probe; values made up).
const initialization = {
  claude_code_version: '2.1.333',
  current_permission_mode: 'default',
  account: {
    email: 'dev@example.com',
    organization: 'Example Org',
    subscriptionType: 'max',
    apiProvider: 'firstParty'
  }
}
const init = {
  type: 'system',
  subtype: 'init',
  cwd: '/work/repo',
  session_id: 'claude-session-1',
  model: 'claude-opus-5-5',
  permissionMode: 'acceptEdits',
  claude_code_version: '2.1.333',
  output_style: 'default',
  additional_directories: ['/work/shared', 7],
  mcp_servers: [
    { name: 'github', status: 'connected', source: 'user' },
    { name: 'gmail', status: 'needs-auth' },
    { status: 'connected' }
  ]
}

describe('claudeChatStatusFrom', () => {
  it('reads a running chat from its initialize reply and init frame', () => {
    expect(
      claudeChatStatusFrom({
        sessionId: 'chat-1',
        record: { options: { model: 'opus', effort: 'high', fastMode: 'false' } },
        live: {
          providerSessionId: 'claude-session-1',
          cwd: '/work/repo',
          configDir: '/home/me/.claude',
          initialization,
          init
        },
        orcaAccount: 'dev@example.com'
      })
    ).toEqual({
      sessionId: 'chat-1',
      running: true,
      version: '2.1.333',
      model: 'claude-opus-5-5',
      chosenModel: 'opus',
      effort: 'high',
      fastMode: false,
      permissionMode: 'acceptEdits',
      account: {
        email: 'dev@example.com',
        organization: 'Example Org',
        plan: 'max',
        provider: 'firstParty'
      },
      orcaAccount: 'dev@example.com',
      cwd: '/work/repo',
      additionalDirectories: ['/work/shared'],
      outputStyle: 'default',
      claudeSessionId: 'claude-session-1',
      configDir: '/home/me/.claude',
      mcpServers: [
        { name: 'github', status: 'connected', source: 'user' },
        { name: 'gmail', status: 'needs-auth' }
      ]
    })
  })

  it("shows a resting chat's own choices only", () => {
    expect(
      claudeChatStatusFrom({
        sessionId: 'chat-2',
        record: { options: { model: 'sonnet' }, permissionMode: 'plan', launchDirectory: '/w' }
      })
    ).toEqual({
      sessionId: 'chat-2',
      running: false,
      chosenModel: 'sonnet',
      permissionMode: 'plan',
      cwd: '/w'
    })
  })

  it('ignores malformed provider frames', () => {
    expect(
      claudeChatStatusFrom({
        sessionId: 'chat-3',
        record: {},
        live: {
          providerSessionId: 'p',
          cwd: '/c',
          configDir: '/d',
          initialization: 'nonsense',
          init: { model: 5, mcp_servers: 'x', account: [] }
        }
      })
    ).toEqual({
      sessionId: 'chat-3',
      running: true,
      cwd: '/c',
      claudeSessionId: 'p',
      configDir: '/d'
    })
  })
})

describe('liveClaudeChatStatusFacts', () => {
  it('waits briefly for a starting process, then answers without its facts', async () => {
    vi.useFakeTimers()
    try {
      const pending = liveClaudeChatStatusFacts(
        {
          providerSessionId: 'p',
          connection: {},
          initialization: { facts: new Promise(() => {}), claudeConfigDir: '/d', cwd: '/c' }
        },
        100
      )
      await vi.advanceTimersByTimeAsync(100)
      await expect(pending).resolves.toEqual({
        providerSessionId: 'p',
        cwd: '/c',
        configDir: '/d',
        initialization: undefined,
        init: undefined
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('is undefined for a chat with no process', async () => {
    await expect(liveClaudeChatStatusFacts(undefined)).resolves.toBeUndefined()
  })
})

describe('claudeChatStatusLine', () => {
  it('summarizes without the account email or Orca account', () => {
    const line = claudeChatStatusLine(
      claudeChatStatusFrom({
        sessionId: 'chat-1',
        record: { options: { effort: 'high' } },
        live: {
          providerSessionId: 'claude-session-1',
          cwd: '/work/repo',
          configDir: '/d',
          initialization,
          init
        },
        orcaAccount: 'dev@example.com'
      })
    )
    expect(line).toContain('Claude Code 2.1.333')
    expect(line).toContain('model claude-opus-5-5')
    expect(line).toContain('plan max')
    expect(line).toContain('folder /work/repo')
    expect(line).toContain('MCP 1 connected, 1 needs-auth')
    expect(line).not.toContain('dev@example.com')
    expect(line).toMatch(/\/status opens the full panel\.$/)
  })

  it('says when Claude is not running', () => {
    expect(claudeChatStatusLine({ sessionId: 'c', running: false })).toMatch(
      /^Claude isn't running in this chat/
    )
  })
})

describe('the live-session registry and the RPC read', () => {
  afterEach(() => forgetClaudeChatStatusSessionsForTests())

  it('forgets a process when it exits', async () => {
    let exit = (): void => {}
    const exited = new Promise<void>((resolve) => {
      exit = resolve
    })
    observeClaudeChatStatusSession('chat-1', {
      providerSessionId: 'p',
      connection: { exited },
      initialization: { claudeConfigDir: '/d', cwd: '/c' }
    })
    expect(liveClaudeChatStatusSession('chat-1')).toBeDefined()
    exit()
    await exited
    await Promise.resolve()
    expect(liveClaudeChatStatusSession('chat-1')).toBeUndefined()
  })

  it('answers for Claude chats only', async () => {
    const host = (provider: string | undefined) => ({
      deps: {
        store: {
          getRecord: () => (provider ? { provider, options: { model: 'opus' } } : undefined)
        }
      }
    })
    // @ts-expect-error -- a minimal host: only the record store is read.
    await expect(readClaudeChatStatus(host('codex'), 'c')).rejects.toThrow(
      CLAUDE_CHAT_STATUS_ONLY_CLAUDE
    )
    // @ts-expect-error -- a minimal host: only the record store is read.
    await expect(readClaudeChatStatus(host('claude'), 'c')).resolves.toMatchObject({
      sessionId: 'c',
      running: false,
      chosenModel: 'opus'
    })
  })
})
