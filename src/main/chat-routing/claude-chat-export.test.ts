import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NativeChatMessage } from '../../shared/native-chat/native-chat-types'
import {
  CLAUDE_EXPORT_TEXT_MAX_BYTES,
  claudeExportFileName,
  claudeExportLine,
  claudeExportName,
  claudeExportPreview,
  claudeExportText,
  saveClaudeExport,
  type ClaudeExportFacts
} from './claude-chat-export'
import { CLAUDE_CHAT_EXPORT_ONLY_CLAUDE, claudeChatExport } from './claude-chat-export-rpc'

function message(role: NativeChatMessage['role'], text: string): NativeChatMessage {
  return {
    id: `${role}-${text}`,
    role,
    blocks: [{ type: 'text', text }],
    timestamp: null,
    source: 'transcript'
  }
}

const NOW = new Date('2026-12-06T10:20:30.000Z')

function facts(overrides: Partial<ClaudeExportFacts> = {}): ClaudeExportFacts {
  return {
    sessionId: 'c',
    messages: [
      message('user', 'Fix the flaky checkout test, please!'),
      message('assistant', 'Fixed: the test waited on a timer.')
    ],
    shortened: 0,
    truncated: false,
    cwd: '/w/app',
    now: NOW,
    ...overrides
  }
}

describe('claude export text', () => {
  it('writes a header and each message as a hand-off transcript does', () => {
    expect(claudeExportText(facts({ shortened: 2 }))).toBe(
      [
        'Claude chat exported from Orca on 2026-12-06T10:20:30.000Z',
        'Folder: /w/app',
        '2 long tool output(s) are shortened to their start and end.',
        '',
        '[user] Fix the flaky checkout test, please!',
        '',
        '[assistant] Fixed: the test waited on a timer.',
        ''
      ].join('\n')
    )
  })

  it('names the file from the date and the first message, as Claude Code does', () => {
    expect(claudeExportFileName(facts().messages, NOW)).toBe(
      '2026-12-06-fix-the-flaky-checkout-test-please.txt'
    )
    expect(claudeExportFileName([], NOW)).toBe('2026-12-06-conversation.txt')
  })

  it('previews counts and leaves out the text of an export too large to copy', () => {
    expect(claudeExportPreview(facts())).toMatchObject({
      messages: 2,
      shortened: 0,
      truncated: false,
      cwd: '/w/app',
      text: expect.stringContaining('[user] Fix')
    })
    const huge = message('assistant', 'x'.repeat(CLAUDE_EXPORT_TEXT_MAX_BYTES))
    const large = claudeExportPreview(facts({ messages: [huge] }))
    expect(large.text).toBeUndefined()
    expect(large.bytes).toBeGreaterThan(CLAUDE_EXPORT_TEXT_MAX_BYTES)
  })

  it('accepts plain file names only', () => {
    expect(claudeExportName(' notes ')).toBe('notes.txt')
    expect(claudeExportName('notes.md')).toBe('notes.md')
    for (const bad of ['', '../x.txt', 'a/b.txt', 'a\\b.txt', '.env', 'C:x.txt']) {
      expect(claudeExportName(bad), bad).toBeNull()
    }
  })
})

describe('saveClaudeExport', () => {
  let dir: string | null = null
  afterEach(() => {
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
      dir = null
    }
  })

  it('writes a new file in the chat folder and never replaces one', async () => {
    dir = mkdtempSync(join(tmpdir(), 'oh-export-'))
    const saved = await saveClaudeExport(facts({ cwd: dir }), 'chat')
    expect(saved).toMatchObject({
      savedPath: join(dir, 'chat.txt'),
      message: `Saved this conversation to ${join(dir, 'chat.txt')}.`
    })
    expect(readFileSync(join(dir, 'chat.txt'), 'utf8')).toContain('[assistant] Fixed')
    writeFileSync(join(dir, 'keep.txt'), 'mine')
    const again = await saveClaudeExport(facts({ cwd: dir }), 'keep.txt')
    expect(again).toMatchObject({ refused: true, message: expect.stringMatching(/already exists/) })
    expect(readFileSync(join(dir, 'keep.txt'), 'utf8')).toBe('mine')
  })

  it('refuses without a folder, without messages, or with an unsafe name, writing nothing', async () => {
    const write = vi.fn(async () => {})
    const cases: [Partial<ClaudeExportFacts>, string | undefined][] = [
      [{ cwd: undefined }, undefined],
      [{ cwd: 'relative' }, undefined],
      [{ messages: [] }, undefined],
      [{}, '../escape.txt']
    ]
    for (const [override, name] of cases) {
      await expect(saveClaudeExport(facts(override), name, write)).resolves.toMatchObject({
        refused: true
      })
    }
    expect(write).not.toHaveBeenCalled()
  })

  it('uses the suggested name when none is given', async () => {
    const write = vi.fn(async () => {})
    await saveClaudeExport(facts(), undefined, write)
    expect(write).toHaveBeenCalledWith(
      '/w/app/2026-12-06-fix-the-flaky-checkout-test-please.txt',
      expect.any(String)
    )
  })

  it('answers a bare /export in one line', () => {
    expect(claudeExportLine(claudeExportPreview(facts()))).toBe(
      "This conversation has 2 messages. Send /export <file name> to save it as a text file in this chat's folder; on the desktop, /export opens Copy and Save."
    )
  })
})

describe('claudeChatExport', () => {
  it('answers for Claude chats only', async () => {
    const host = { deps: { store: { getRecord: () => ({ provider: 'codex' }) } } }
    // @ts-expect-error -- a minimal host: only the record store is read.
    await expect(claudeChatExport(host, { sessionId: 'c', action: 'preview' })).rejects.toThrow(
      CLAUDE_CHAT_EXPORT_ONLY_CLAUDE
    )
  })

  it("reads the chat's journal, whether or not Claude runs", async () => {
    const continuationContext = vi.fn(async () => ({
      cursor: { epoch: 1, sequence: 1 },
      items: [],
      submissions: [],
      continued: [{ index: 0, itemId: 'i', revision: 1, field: 'output', bytes: 99 }],
      truncated: true
    }))
    const host = {
      deps: {
        now: () => NOW.getTime(),
        store: { getRecord: () => ({ provider: 'claude', launchDirectory: '/w/app' }) }
      },
      conversation: async () => ({ journal: { reads: { continuationContext } } })
    }
    // @ts-expect-error -- a minimal host: the record store and the journal read.
    const result = await claudeChatExport(host, { sessionId: 'rest-1', action: 'preview' })
    expect(continuationContext).toHaveBeenCalledWith()
    expect(result).toMatchObject({
      sessionId: 'rest-1',
      cwd: '/w/app',
      messages: 0,
      shortened: 1,
      truncated: true,
      fileName: '2026-12-06-conversation.txt'
    })
  })
})
