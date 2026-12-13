import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { claudeFoldersLine, runClaudeFolders, type ClaudeFoldersDeps } from './claude-chat-folders'
import { CLAUDE_CHAT_FOLDERS_ONLY_CLAUDE, claudeChatFolders } from './claude-chat-folders-rpc'
import {
  ClaudeChatFolderStore,
  useClaudeChatFolderStoreForTests
} from '../claude/chat-status/claude-chat-folder-store'
import {
  forgetClaudeChatStatusSessionsForTests,
  observeClaudeChatStatusSession
} from '../claude/chat-status/claude-chat-status-sessions'

function deps(overrides: Partial<ClaudeFoldersDeps> = {}) {
  let stored: string[] = ['/w/shared']
  const base: ClaudeFoldersDeps = {
    get: async () => stored,
    set: async (folders) => {
      stored = [...folders]
    },
    isDirectory: async (path) => path !== '/w/a-file.txt',
    reported: ['/w/shared', '/tmp/orca-attachments'],
    cwd: '/w/app',
    ...overrides
  }
  return { deps: base, stored: () => stored }
}

describe('runClaudeFolders', () => {
  it('lists the added folders apart from the ones set at launch', async () => {
    const { deps: d } = deps()
    await expect(runClaudeFolders('c', 'list', undefined, d)).resolves.toEqual({
      sessionId: 'c',
      cwd: '/w/app',
      added: ['/w/shared'],
      fromLaunch: ['/tmp/orca-attachments'],
      running: false
    })
  })

  it('adds a folder and hands the whole list to the running Claude', async () => {
    const apply = vi.fn(async () => {})
    const { deps: d, stored } = deps({ apply })
    const result = await runClaudeFolders('c', 'add', ' /w/docs/ ', d)
    expect(stored()).toEqual(['/w/shared', '/w/docs/'])
    expect(apply).toHaveBeenCalledWith(['/w/shared', '/w/docs/'])
    expect(result).toMatchObject({
      running: true,
      message: 'Claude can now read and edit /w/docs/ in this chat.'
    })
    expect(result.refused).toBeUndefined()
  })

  it('refuses relative paths, files, the chat folder and repeats, changing nothing', async () => {
    const apply = vi.fn(async () => {})
    const { deps: d, stored } = deps({ apply })
    for (const path of ['docs', '/w/a-file.txt', '/w/app', '/w/shared', '']) {
      await expect(runClaudeFolders('c', 'add', path, d)).resolves.toMatchObject({ refused: true })
    }
    expect(stored()).toEqual(['/w/shared'])
    expect(apply).not.toHaveBeenCalled()
  })

  it('removes a folder it added, and only those', async () => {
    const { deps: d, stored } = deps({ apply: async () => {} })
    await expect(
      runClaudeFolders('c', 'remove', '/tmp/orca-attachments', d)
    ).resolves.toMatchObject({
      refused: true
    })
    await expect(runClaudeFolders('c', 'remove', '/w/shared', d)).resolves.toMatchObject({
      added: [],
      message: 'Claude no longer gets /w/shared in this chat.'
    })
    expect(stored()).toEqual([])
  })

  it('saves for the next start when no Claude runs, and says when the running one refused', async () => {
    const { deps: resting } = deps()
    await expect(runClaudeFolders('c', 'add', '/w/docs', resting)).resolves.toMatchObject({
      running: false,
      message: 'Saved: Claude gets /w/docs when it starts in this chat.'
    })
    const { deps: failing } = deps({
      apply: async () => {
        throw new Error('timeout')
      }
    })
    await expect(runClaudeFolders('c', 'add', '/w/docs', failing)).resolves.toMatchObject({
      message: expect.stringMatching(/^Saved, but the running Claude did not take the change/)
    })
  })

  it('answers a bare /add-dir in one line', () => {
    expect(
      claudeFoldersLine({ sessionId: 'c', added: ['/w/shared'], fromLaunch: [], running: true })
    ).toBe(
      'Folders added to this chat: /w/shared. Send /add-dir <full path> to add one; on the desktop, /add-dir opens the list with Remove.'
    )
  })
})

describe('the folder store and a restarted Claude', () => {
  let dir: string | null = null
  afterEach(() => {
    useClaudeChatFolderStoreForTests(null)
    forgetClaudeChatStatusSessionsForTests()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
      dir = null
    }
  })

  it("keeps a chat's folders in Orca's own file and hands them to its next Claude", async () => {
    dir = mkdtempSync(join(tmpdir(), 'oh-folders-'))
    const store = new ClaudeChatFolderStore(join(dir, 'folders.json'))
    useClaudeChatFolderStoreForTests(store)
    await store.set('chat-1', ['/w/shared', '/w/shared', '/w/docs'])
    await expect(store.get('chat-1')).resolves.toEqual(['/w/shared', '/w/docs'])
    expect(JSON.parse(readFileSync(join(dir, 'folders.json'), 'utf8'))).toEqual({
      chats: { 'chat-1': ['/w/shared', '/w/docs'] }
    })
    const applyFlagSettings = vi.fn(async () => {})
    observeClaudeChatStatusSession('chat-1', {
      providerSessionId: 'p',
      connection: { applyFlagSettings },
      initialization: { claudeConfigDir: '/d', cwd: '/w/app' }
    })
    await vi.waitFor(() =>
      expect(applyFlagSettings).toHaveBeenCalledWith(
        { permissions: { additionalDirectories: ['/w/shared', '/w/docs'] } },
        expect.objectContaining({ timeoutMs: expect.any(Number) })
      )
    )
    await Promise.all([store.set('chat-1', []), store.set('chat-2', ['/w/x'])])
    await expect(store.get('chat-1')).resolves.toEqual([])
    await expect(store.get('chat-2')).resolves.toEqual(['/w/x'])
    expect(readdirSync(dir)).toEqual(['folders.json'])
  })
})

describe('claudeChatFolders', () => {
  it('answers for Claude chats only', async () => {
    const host = { deps: { store: { getRecord: () => ({ provider: 'codex' }) } } }
    // @ts-expect-error -- a minimal host: only the record store is read.
    await expect(claudeChatFolders(host, { sessionId: 'c', action: 'list' })).rejects.toThrow(
      CLAUDE_CHAT_FOLDERS_ONLY_CLAUDE
    )
  })

  it("adds to a resting chat's list for its next start", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'oh-folders-'))
    try {
      const store = new ClaudeChatFolderStore(join(dir, 'folders.json'))
      const host = {
        deps: { store: { getRecord: () => ({ provider: 'claude', launchDirectory: '/w/app' }) } }
      }
      const result = await claudeChatFolders(
        // @ts-expect-error -- a minimal host: only the record store is read.
        host,
        { sessionId: 'rest-1', action: 'add', path: '/w/docs' },
        store,
        async () => true
      )
      expect(result).toMatchObject({ running: false, added: ['/w/docs'], cwd: '/w/app' })
      await expect(store.get('rest-1')).resolves.toEqual(['/w/docs'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
