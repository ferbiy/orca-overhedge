// Overhedge: the extra folders each Claude chat was given with `/add-dir` (Orca's own record, in
// Orca's user-data folder). Keyed by the chat's /clear root, like the account pins, so a /clear
// keeps them. This is not a Claude settings file and Claude never reads it: Orca hands the list
// to the running Claude through `apply_flag_settings`.
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { writeFileAtomically } from '../../filesystem/atomic-file-publication'
import { getCanonicalUserDataPath } from '../../persistence/loading-store/user-data-path'

export const CLAUDE_CHAT_FOLDERS_FILE = 'overhedge-chat-folders.json'
const MAX_FOLDERS_PER_CHAT = 32

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export class ClaudeChatFolderStore {
  constructor(readonly path: string) {}

  private read(): Record<string, string[]> {
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(this.path, 'utf8'))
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

  get(chatId: string): string[] {
    return this.read()[chatId] ?? []
  }

  set(chatId: string, folders: readonly string[]): void {
    const chats = this.read()
    const kept = [...new Set(folders)].slice(0, MAX_FOLDERS_PER_CHAT)
    if (kept.length === 0) {
      delete chats[chatId]
    } else {
      chats[chatId] = kept
    }
    mkdirSync(dirname(this.path), { recursive: true })
    writeFileAtomically(this.path, `${JSON.stringify({ chats }, null, 2)}\n`, { mode: 0o600 })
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
