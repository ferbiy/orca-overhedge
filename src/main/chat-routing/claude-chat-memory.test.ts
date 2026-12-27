import { describe, expect, it } from 'vitest'
import {
  CLAUDE_MEMORY_PREVIEW_BYTES,
  claudeMemoryCandidates,
  claudeMemoryLine,
  managedClaudeMemoryPath,
  readClaudeMemoryFiles,
  type ClaudeMemoryFs
} from './claude-chat-memory'
import { CLAUDE_CHAT_MEMORY_ONLY_CLAUDE, readClaudeChatMemory } from './claude-chat-memory-rpc'

/** A fake host disk: path -> contents; folders list the names under them. */
function fakeFs(files: Record<string, string>): ClaudeMemoryFs & { reads: string[] } {
  const reads: string[] = []
  return {
    reads,
    stat: async (path) =>
      path in files ? { size: files[path].length, mtimeMs: Date.UTC(2026, 11, 1) } : null,
    readStart: async (path, bytes) => {
      reads.push(path)
      return files[path].slice(0, bytes)
    },
    list: async (dir) =>
      Object.keys(files)
        .filter((path) => path.startsWith(`${dir}/`) && !path.slice(dir.length + 1).includes('/'))
        .map((path) => path.slice(dir.length + 1))
  }
}

describe('claudeMemoryCandidates', () => {
  it("lists them in Claude's reading order", () => {
    const candidates = claudeMemoryCandidates({
      cwd: '/home/dev/work/app',
      configDir: '/home/dev/.claude',
      platform: 'linux'
    })
    expect(candidates.map(({ scope, path }) => `${scope} ${path}`)).toEqual([
      'managed /etc/claude-code/CLAUDE.md',
      'user /home/dev/.claude/CLAUDE.md',
      'parent /home/CLAUDE.md',
      'parent /home/dev/CLAUDE.md',
      'parent /home/dev/work/CLAUDE.md',
      'project /home/dev/work/app/CLAUDE.md',
      'project-dir /home/dev/work/app/.claude/CLAUDE.md',
      'local /home/dev/work/app/CLAUDE.local.md'
    ])
  })

  it("knows each platform's managed file", () => {
    expect(managedClaudeMemoryPath('darwin')).toBe(
      '/Library/Application Support/ClaudeCode/CLAUDE.md'
    )
    expect(managedClaudeMemoryPath('linux')).toBe('/etc/claude-code/CLAUDE.md')
  })
})

describe('readClaudeMemoryFiles', () => {
  const long = 'x'.repeat(CLAUDE_MEMORY_PREVIEW_BYTES + 10)
  const disk = {
    '/home/dev/.claude/CLAUDE.md': '# Me\nUse pnpm.',
    '/home/dev/work/CLAUDE.md': '# Work',
    '/home/dev/work/app/CLAUDE.md': long,
    '/home/dev/.claude/projects/app/memory/MEMORY.md': '- [Build](build.md)',
    '/home/dev/.claude/projects/app/memory/build.md': 'Run checks on the server.',
    '/home/dev/.claude/projects/app/memory/zz.txt': 'not a note'
  }

  it('shows the files that matter: the present ones, and where the main ones would go', async () => {
    const memory = await readClaudeMemoryFiles(
      {
        sessionId: 'chat-1',
        cwd: '/home/dev/work/app',
        configDir: '/home/dev/.claude',
        autoMemoryDir: '/home/dev/.claude/projects/app/memory',
        platform: 'linux'
      },
      fakeFs(disk)
    )
    expect(memory.files.map((file) => [file.scope, file.path, file.exists])).toEqual([
      ['user', '/home/dev/.claude/CLAUDE.md', true],
      ['parent', '/home/dev/work/CLAUDE.md', true],
      ['project', '/home/dev/work/app/CLAUDE.md', true],
      ['local', '/home/dev/work/app/CLAUDE.local.md', false]
    ])
    expect(memory.files[0]).toMatchObject({ bytes: 14, preview: '# Me\nUse pnpm.' })
    expect(memory.files[2]).toMatchObject({ previewTruncated: true })
    expect(memory.files[2]?.preview).toHaveLength(CLAUDE_MEMORY_PREVIEW_BYTES)
    expect(memory.autoMemory?.files.map((file) => file.path.split('/').at(-1))).toEqual([
      'MEMORY.md',
      'build.md'
    ])
  })

  it('names the files in its one-line answer', () => {
    expect(
      claudeMemoryLine({
        sessionId: 'c',
        files: [
          { scope: 'user', path: '/h/.claude/CLAUDE.md', exists: true },
          { scope: 'project', path: '/w/CLAUDE.md', exists: false }
        ],
        autoMemory: { dir: '/h/m', files: [], more: 3 }
      })
    ).toBe(
      'Memory files Claude reads here: /h/.claude/CLAUDE.md. Auto memory: 3 notes in /h/m. On the desktop, /memory opens them with a preview and Open in editor.'
    )
    expect(claudeMemoryLine({ sessionId: 'c', files: [] })).toMatch(/^No CLAUDE.md file is in use/)
  })
})

describe('readClaudeChatMemory', () => {
  const host = (record: unknown) => ({ deps: { store: { getRecord: () => record } } })

  it('answers for Claude chats only', async () => {
    // @ts-expect-error -- a minimal host: only the record store is read.
    await expect(readClaudeChatMemory(host({ provider: 'codex' }), 'c')).rejects.toThrow(
      CLAUDE_CHAT_MEMORY_ONLY_CLAUDE
    )
  })

  it("reads a resting chat's folder and account home, never writing", async () => {
    const fs = fakeFs({ '/acct/CLAUDE.md': 'hi' })
    const memory = await readClaudeChatMemory(
      // @ts-expect-error -- a minimal host: only the record store is read.
      host({ provider: 'claude', launchDirectory: '/w/app', accountHome: { path: '/acct' } }),
      'c',
      fs
    )
    expect(memory.cwd).toBe('/w/app')
    expect(memory.files.find((file) => file.scope === 'user')).toMatchObject({
      path: '/acct/CLAUDE.md',
      exists: true
    })
    expect(memory.autoMemory).toBeUndefined()
    expect(fs.reads).toEqual(['/acct/CLAUDE.md'])
  })
})
