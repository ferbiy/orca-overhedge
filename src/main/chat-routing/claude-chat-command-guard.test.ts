import { describe, expect, it, vi } from 'vitest'
import {
  SettingsConfirmations,
  interceptClaudeChatCommand,
  type ClaudeChatCommandHost
} from './claude-chat-command-guard'
import { OrcaCommandReplyLedger } from '../native-chat/agent-session-wire/orca-commands/structured-agent-session-orca-notice'
import { SETTINGS_CONFIRM_WINDOW_MS } from '../../shared/chat-routing/claude-chat-commands'

const CHAT = 'chat-1'

function fakeHost(overrides: Partial<ClaudeChatCommandHost> = {}) {
  let clock = 1_000
  const notices: { id: string; text: string; tone?: string }[] = []
  const host: ClaudeChatCommandHost = {
    provider: () => 'claude',
    catalog: () => [{ name: 'compact' }, { name: 'context' }],
    appendOrcaNotice: vi.fn(async (_sessionId, id, text, tone) => {
      notices.push({ id, text, ...(tone ? { tone } : {}) })
      return { fence: 3, cursor: { epoch: 'e1', sequence: notices.length } }
    }),
    rename: vi.fn(async () => true),
    regenerateName: vi.fn(() => true),
    fastMode: vi.fn(() => false),
    setFastMode: vi.fn(async () => ({ ok: true as const })),
    now: () => clock,
    ...overrides
  }
  return {
    host,
    notices,
    advance: (ms: number) => {
      clock += ms
    }
  }
}

let operation = 0
function send(text: string, clientOperationId = `op-${++operation}`) {
  return {
    envelope: { sessionId: CHAT, clientOperationId },
    body: { blocks: [{ type: 'text', text }] }
  }
}

function run(
  host: ClaudeChatCommandHost,
  params: Parameters<typeof interceptClaudeChatCommand>[1],
  state = { ledger: new OrcaCommandReplyLedger(), confirmations: new SettingsConfirmations() }
) {
  return interceptClaudeChatCommand(host, params, state.ledger, state.confirmations)
}

describe('terminal-only commands', () => {
  it('answers with an Orca row and accepts the send, so nothing reaches Claude', async () => {
    const { host, notices } = fakeHost()
    const reply = await run(host, send('/permissions', 'op-perm'))
    expect(reply).toMatchObject({
      ok: true,
      fence: 3,
      value: { clientMessageId: 'op-perm', queued: { state: 'dispatched' } }
    })
    expect(notices).toEqual([
      {
        id: 'overhedge-chat-command:op-perm',
        text: expect.stringMatching(/^\/permissions only works in Claude Code's terminal screen/)
      }
    ])
  })

  it('leaves a name the session reports to Claude (drift guard)', async () => {
    const { host, notices } = fakeHost({ catalog: () => [{ name: 'memory' }] })
    expect(await run(host, send('/memory'))).toBeNull()
    expect(notices).toEqual([])
  })

  it('leaves other agents, ordinary messages, unknown commands and attachments alone', async () => {
    const { host } = fakeHost()
    expect(await run(fakeHost({ provider: () => 'codex' }).host, send('/hooks'))).toBeNull()
    expect(await run(host, send('what does /hooks do?'))).toBeNull()
    expect(await run(host, send('/my-own-command'))).toBeNull()
    expect(await run(host, send('/context'))).toBeNull()
    expect(
      await run(host, {
        envelope: { sessionId: CHAT, clientOperationId: 'op-img' },
        body: { blocks: [{ type: 'text', text: '/hooks' }, { type: 'image' }] }
      })
    ).toBeNull()
  })

  it('refuses the send when its row cannot be written, so the draft comes back', async () => {
    const { host } = fakeHost({ appendOrcaNotice: async () => null })
    expect(await run(host, send('/hooks'))).toMatchObject({ ok: false })
  })

  it('gives a retried send its first answer', async () => {
    const { host, notices } = fakeHost()
    const state = {
      ledger: new OrcaCommandReplyLedger(),
      confirmations: new SettingsConfirmations()
    }
    await run(host, send('/status', 'op-retry'), state)
    expect(await run(host, send('/status', 'op-retry'), state)).toMatchObject({
      ok: true,
      replayed: true
    })
    expect(notices).toHaveLength(1)
  })
})

describe('settings guard', () => {
  it('asks first, then lets the same command through when it is sent again in time', async () => {
    const { host, notices } = fakeHost()
    const state = {
      ledger: new OrcaCommandReplyLedger(),
      confirmations: new SettingsConfirmations()
    }
    expect(await run(host, send('/config verbose=true'), state)).toMatchObject({ ok: true })
    expect(notices[0]).toMatchObject({
      tone: 'warning',
      text: expect.stringContaining('send the same command again within 2 minutes')
    })
    expect(await run(host, send('/config   verbose=true'), state)).toBeNull()
    expect(notices).toHaveLength(1)
  })

  it('asks again after the window, or for a different command', async () => {
    const { host, notices, advance } = fakeHost()
    const state = {
      ledger: new OrcaCommandReplyLedger(),
      confirmations: new SettingsConfirmations()
    }
    await run(host, send('/autocompact 500k'), state)
    advance(SETTINGS_CONFIRM_WINDOW_MS + 1)
    expect(await run(host, send('/autocompact 500k'), state)).toMatchObject({ ok: true })
    expect(await run(host, send('/autocompact 600k'), state)).toMatchObject({ ok: true })
    expect(notices).toHaveLength(3)
  })

  it('does not count a retry of the warned send as the confirmation', async () => {
    const { host, notices } = fakeHost()
    const state = {
      ledger: new OrcaCommandReplyLedger(),
      confirmations: new SettingsConfirmations()
    }
    await run(host, send('/config theme=dark', 'op-warned'), state)
    expect(await run(host, send('/config theme=dark', 'op-warned'), state)).toMatchObject({
      replayed: true
    })
    expect(notices).toHaveLength(1)
    // The real repeat still confirms, and a retry of that one passes again.
    expect(await run(host, send('/config theme=dark', 'op-yes'), state)).toBeNull()
    expect(await run(host, send('/config theme=dark', 'op-yes'), state)).toBeNull()
  })

  it('lets the read-only forms through untouched', async () => {
    const { host } = fakeHost()
    expect(await run(host, send('/config'))).toBeNull()
    expect(await run(host, send('/autocompact'))).toBeNull()
  })
})

describe('/rename', () => {
  it('renames the Orca chat with the name typed', async () => {
    const { host, notices } = fakeHost()
    await run(host, send('/rename  Release prep '))
    expect(host.rename).toHaveBeenCalledWith(CHAT, 'Release prep')
    expect(notices[0]?.text).toBe('Renamed this chat to "Release prep".')
  })

  it('names the chat from the conversation when no name is given', async () => {
    const { host, notices } = fakeHost()
    await run(host, send('/rename'))
    expect(host.regenerateName).toHaveBeenCalledWith(CHAT)
    expect(notices[0]?.text).toBe('Orca is naming this chat from the conversation.')
  })

  it('says so when the rename fails', async () => {
    const { host, notices } = fakeHost({ rename: async () => false })
    await run(host, send('/rename x'))
    expect(notices[0]).toMatchObject({ tone: 'warning' })
  })
})

describe('/fast', () => {
  it('toggles, turns on and turns off the chat option', async () => {
    const { host, notices } = fakeHost({ fastMode: () => true })
    await run(host, send('/fast', 'op-toggle'))
    await run(host, send('/fast on', 'op-on'))
    await run(host, send('/fast OFF', 'op-off'))
    expect(host.setFastMode).toHaveBeenNthCalledWith(1, CHAT, 'op-toggle', false)
    expect(host.setFastMode).toHaveBeenNthCalledWith(2, CHAT, 'op-on', true)
    expect(host.setFastMode).toHaveBeenNthCalledWith(3, CHAT, 'op-off', false)
    expect(notices.map((notice) => notice.text)).toEqual([
      'Fast mode is off for this chat.',
      'Fast mode is on for this chat.',
      'Fast mode is off for this chat.'
    ])
  })

  it('answers usage for other words and reports a refusal', async () => {
    const { host, notices } = fakeHost({
      setFastMode: async () => ({ ok: false as const, reason: 'not offered for this model' })
    })
    await run(host, send('/fast maybe'))
    await run(host, send('/fast on'))
    expect(notices.map((notice) => notice.text)).toEqual([
      'Usage: /fast, /fast on or /fast off.',
      'Orca could not turn fast mode on for this chat: not offered for this model'
    ])
  })
})

describe('commands Orca has a panel for', () => {
  it("answers /status from a phone or older desktop with the chat's status line", async () => {
    const panelText = vi.fn(async () => 'Claude Code 2.1.333 \u00b7 model opus.')
    const { host, notices } = fakeHost({ panelText })
    await run(host, send('/status'))
    expect(panelText).toHaveBeenCalledWith(CHAT, 'status', '')
    expect(notices[0]?.text).toBe('Claude Code 2.1.333 \u00b7 model opus.')
  })

  it('falls back to the pointer row when the status cannot be read', async () => {
    const { host, notices } = fakeHost({
      panelText: async () => {
        throw new Error('no record')
      }
    })
    await run(host, send('/status'))
    expect(notices[0]?.text).toMatch(/^\/status only works in Claude Code's terminal screen/)
  })
})

describe('/help where no panel opens', () => {
  it('answers with the grouped command line', async () => {
    const panelText = vi.fn(async (_sessionId: string, name: string) =>
      name === 'help' ? 'Orca: /model, /effort.' : undefined
    )
    const { host, notices } = fakeHost({ panelText })
    await run(host, send('/help'))
    expect(panelText).toHaveBeenCalledWith(CHAT, 'help', '')
    expect(notices[0]?.text).toBe('Orca: /model, /effort.')
  })
})

describe('/add-dir where no panel opens', () => {
  it('hands the typed path to the host and answers with what happened', async () => {
    const panelText = vi.fn(async () => 'Claude can now read and edit /w/docs in this chat.')
    const { host, notices } = fakeHost({ panelText })
    await run(host, send('/add-dir /w/docs'))
    expect(panelText).toHaveBeenCalledWith(CHAT, 'add-dir', '/w/docs')
    expect(notices[0]?.text).toBe('Claude can now read and edit /w/docs in this chat.')
  })
})
