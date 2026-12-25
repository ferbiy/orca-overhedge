// Overhedge: the extra folders each Claude chat was given with `/add-dir` (Orca's own record, in
// Orca's user-data folder). Keyed by the chat's /clear root, like the account pins, so a /clear
// keeps them. This is not a Claude settings file and Claude never reads it: Orca hands the list
// to the running Claude through `apply_flag_settings`.
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { runKeyedSerializedOperation } from '../../../shared/concurrency/keyed-serialized-operations'
import { renameFileWithWindowsRetryAsync } from '../../../shared/file-write/windows-retry-file-operations'
import { getCanonicalUserDataPath } from '../../persistence/loading-store/user-data-path'

export const CLAUDE_CHAT_FOLDERS_FILE = 'overhedge-chat-folders.json'
const MAX_FOLDERS_PER_CHAT = 32

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// One write at a time per file: each rewrites the whole record from a fresh read.
const writes = new Map<string, Promise<void>>()

export class ClaudeChatFolderStore {
  constructor(readonly path: string) {}

  private async read(): Promise<Record<string, string[]>> {
    let parsed: unknown
    try {
      parsed = JSON.parse(await readFile(this.path, 'utf8'))
    } catch {
      return {}
    }
    const chats = isRecord(parsed) && isRecord(parsed.chats) ? parsed.chats : {}
    const out: Record<string, string[]> = {}
    for (const [chatId, folders] of Object.entries(chats)) {
      if (Array.isArray(folders)) {
        out[chatId] = folders.filter((entry): entry is string => typeof entry === 'string')
      }
    }
    return out
  }

  async get(chatId: string): Promise<string[]> {
    return (await this.read())[chatId] ?? []
  }

  set(chatId: string, folders: readonly string[]): Promise<void> {
    return runKeyedSerializedOperation(writes, this.path, async () => {
      const chats = await this.read()
      const kept = [...new Set(folders)].slice(0, MAX_FOLDERS_PER_CHAT)
      if (kept.length === 0) {
        delete chats[chatId]
      } else {
        chats[chatId] = kept
      }
      await mkdir(dirname(this.path), { recursive: true })
      // Written beside the record and renamed over it, so a crash never leaves half a file.
      const temporary = `${this.path}.${randomUUID()}.tmp`
      try {
        await writeFile(temporary, `${JSON.stringify({ chats }, null, 2)}\n`, {
          flag: 'wx',
          mode: 0o600
        })
        await renameFileWithWindowsRetryAsync(temporary, this.path)
      } finally {
        await rm(temporary, { force: true }).catch(() => undefined)
      }
    })
  }
}

let store: ClaudeChatFolderStore | null = null

export function claudeChatFolderStore(): ClaudeChatFolderStore {
  store ??= new ClaudeChatFolderStore(join(getCanonicalUserDataPath(), CLAUDE_CHAT_FOLDERS_FILE))
  return store
}

export function useClaudeChatFolderStoreForTests(next: ClaudeChatFolderStore | null): void {
  store = next
}
