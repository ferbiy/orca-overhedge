// Overhedge: the memory files Claude Code reads for a chat (what its terminal `/memory` lists):
// the managed CLAUDE.md, the account's own, every CLAUDE.md in the folders above the chat's folder,
// the project's CLAUDE.md and .claude/CLAUDE.md, CLAUDE.local.md, and Claude's auto memory notes.
// Read-only: it stats files and reads their start; it never creates, edits or deletes anything.
import { open, readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  OverhedgeClaudeMemory,
  OverhedgeClaudeMemoryFile,
  OverhedgeClaudeMemoryScope
} from '../../shared/rpc-contract/overhedge-claude-memory-params'

export const CLAUDE_MEMORY_PREVIEW_BYTES = 4096
const MAX_PARENT_LEVELS = 24
const MAX_AUTO_FILES = 50

export type ClaudeMemoryFs = {
  /** Null when the path does not exist or is not a file. */
  stat: (path: string) => Promise<{ size: number; mtimeMs: number } | null>
  readStart: (path: string, bytes: number) => Promise<string>
  /** File names in a folder; empty when it does not exist. */
  list: (dir: string) => Promise<string[]>
}

export const nodeClaudeMemoryFs: ClaudeMemoryFs = {
  stat: async (path) => {
    const info = await stat(path).catch(() => null)
    return info?.isFile() ? { size: info.size, mtimeMs: info.mtimeMs } : null
  },
  readStart: async (path, bytes) => {
    const handle = await open(path, 'r')
    try {
      const buffer = Buffer.alloc(bytes)
      const { bytesRead } = await handle.read(buffer, 0, bytes, 0)
      return buffer.subarray(0, bytesRead).toString('utf8')
    } finally {
      await handle.close()
    }
  },
  list: async (dir) => readdir(dir).catch(() => [])
}

/** The managed (organization-wide) CLAUDE.md for the host's platform. */
export function managedClaudeMemoryPath(platform: NodeJS.Platform): string {
  if (platform === 'darwin') {
    return '/Library/Application Support/ClaudeCode/CLAUDE.md'
  }
  return platform === 'win32'
    ? 'C:\\Program Files\\ClaudeCode\\CLAUDE.md'
    : '/etc/claude-code/CLAUDE.md'
}

type Candidate = { scope: OverhedgeClaudeMemoryScope; path: string; onlyIfPresent?: true }

/** In Claude's reading order; folders above the chat's folder are listed only where a file is. */
export function claudeMemoryCandidates(input: {
  cwd?: string
  configDir?: string
  platform: NodeJS.Platform
}): Candidate[] {
  const candidates: Candidate[] = [
    { scope: 'managed', path: managedClaudeMemoryPath(input.platform), onlyIfPresent: true }
  ]
  if (input.configDir) {
    candidates.push({ scope: 'user', path: join(input.configDir, 'CLAUDE.md') })
  }
  const { cwd } = input
  if (cwd) {
    const parents: Candidate[] = []
    let dir = dirname(cwd)
    for (let level = 0; level < MAX_PARENT_LEVELS && dir !== dirname(dir); level += 1) {
      parents.push({ scope: 'parent', path: join(dir, 'CLAUDE.md'), onlyIfPresent: true })
      dir = dirname(dir)
    }
    // Outermost first, as Claude reads them.
    candidates.push(...parents.toReversed())
    candidates.push(
      { scope: 'project', path: join(cwd, 'CLAUDE.md') },
      { scope: 'project-dir', path: join(cwd, '.claude', 'CLAUDE.md'), onlyIfPresent: true },
      { scope: 'local', path: join(cwd, 'CLAUDE.local.md') }
    )
  }
  return candidates
}

async function describe(
  fs: ClaudeMemoryFs,
  scope: OverhedgeClaudeMemoryScope,
  path: string
): Promise<OverhedgeClaudeMemoryFile> {
  const info = await fs.stat(path).catch(() => null)
  if (!info) {
    return { scope, path, exists: false }
  }
  const preview = await fs.readStart(path, CLAUDE_MEMORY_PREVIEW_BYTES).catch(() => undefined)
  return {
    scope,
    path,
    exists: true,
    bytes: info.size,
    modifiedAt: info.mtimeMs,
    ...(preview === undefined ? {} : { preview }),
    ...(info.size > CLAUDE_MEMORY_PREVIEW_BYTES ? { previewTruncated: true } : {})
  }
}

/** Auto memory's index first, then its notes by name. */
function autoMemoryOrder(names: readonly string[]): string[] {
  const notes = names.filter((name) => name.toLowerCase().endsWith('.md'))
  return [
    ...notes.filter((name) => name === 'MEMORY.md'),
    ...notes.filter((name) => name !== 'MEMORY.md').sort((a, b) => a.localeCompare(b))
  ]
}

export async function readClaudeMemoryFiles(
  input: {
    sessionId: string
    cwd?: string
    configDir?: string
    autoMemoryDir?: string
    platform: NodeJS.Platform
  },
  fs: ClaudeMemoryFs = nodeClaudeMemoryFs
): Promise<OverhedgeClaudeMemory> {
  const described = await Promise.all(
    claudeMemoryCandidates(input).map(async (candidate) => ({
      candidate,
      file: await describe(fs, candidate.scope, candidate.path)
    }))
  )
  const files = described
    .filter(({ candidate, file }) => file.exists || candidate.onlyIfPresent !== true)
    .map(({ file }) => file)
  const memory: OverhedgeClaudeMemory = {
    sessionId: input.sessionId,
    ...(input.cwd ? { cwd: input.cwd } : {}),
    files
  }
  const dir = input.autoMemoryDir
  if (dir) {
    const names = autoMemoryOrder(await fs.list(dir))
    const shown = names.slice(0, MAX_AUTO_FILES)
    memory.autoMemory = {
      dir,
      files: await Promise.all(shown.map((name) => describe(fs, 'auto', join(dir, name)))),
      ...(names.length > shown.length ? { more: names.length - shown.length } : {})
    }
  }
  return memory
}

/** The row a `/memory` gets where no panel opens (the phone, an older desktop). */
export function claudeMemoryLine(memory: OverhedgeClaudeMemory): string {
  const present = memory.files.filter((file) => file.exists)
  const listed = present.length
    ? `Memory files Claude reads here: ${present.map((file) => file.path).join(', ')}`
    : 'No CLAUDE.md file is in use here yet'
  const auto = memory.autoMemory
    ? `. Auto memory: ${memory.autoMemory.files.length + (memory.autoMemory.more ?? 0)} notes in ${memory.autoMemory.dir}`
    : ''
  return `${listed}${auto}. On the desktop, /memory opens them with a preview and Open in editor.`
}
