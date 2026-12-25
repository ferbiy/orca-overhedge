import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import * as z from 'zod'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import {
  MESSAGE_BOOKMARK_LIMITS,
  MessageBookmarkSchema,
  type MessageBookmark
} from '../../shared/message-bookmarks/message-bookmark-contract'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'

export const MESSAGE_BOOKMARKS_FILE = 'message-bookmarks.json'
const FILE_VERSION = 1

const FileSchema = lazyZodSchema(() =>
  z.object({ version: z.number().int().positive(), bookmarks: z.array(z.unknown()) })
)

export class MessageBookmarkError extends Error {
  constructor(
    readonly code: 'bookmark_limit' | 'bookmark_not_found' | 'bookmarks_newer_version',
    message: string
  ) {
    super(message)
  }
}

type NewBookmark = Omit<MessageBookmark, 'id' | 'createdAt'>

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

export class MessageBookmarkStore {
  private saved: readonly MessageBookmark[] | null = null
  /** The file holds entries this version can't read, which the next write would drop. */
  private dropsEntries = false
  private readonly queue = new Map<string, Promise<void>>()
  private readonly listeners = new Set<() => void>()

  constructor(readonly path: string) {}

  list(): Promise<readonly MessageBookmark[]> {
    return this.saved
      ? Promise.resolve(this.saved)
      : runKeyedSerializedOperation(this.queue, this.path, () => this.load())
  }

  onChanged(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** A message has one bookmark: adding it again answers the one it has. */
  add(input: NewBookmark): Promise<MessageBookmark> {
    return this.change((bookmarks) => {
      const existing = bookmarks.find(
        (entry) => entry.sessionId === input.sessionId && entry.itemId === input.itemId
      )
      if (existing) {
        return { bookmarks, result: existing }
      }
      if (bookmarks.length >= MESSAGE_BOOKMARK_LIMITS.bookmarks) {
        throw new MessageBookmarkError(
          'bookmark_limit',
          `This computer already keeps ${MESSAGE_BOOKMARK_LIMITS.bookmarks} bookmarks. Remove some first.`
        )
      }
      const bookmark = { ...input, id: randomUUID(), createdAt: Date.now() }
      return { bookmarks: [...bookmarks, bookmark], result: bookmark }
    })
  }

  rename(id: string, label: string): Promise<MessageBookmark> {
    return this.change((bookmarks) => {
      const existing = bookmarks.find((entry) => entry.id === id)
      if (!existing) {
        throw new MessageBookmarkError('bookmark_not_found', 'That bookmark was removed.')
      }
      const { label: _previous, ...unnamed } = existing
      const renamed = label ? { ...unnamed, label } : unnamed
      return {
        bookmarks: bookmarks.map((entry) => (entry.id === id ? renamed : entry)),
        result: renamed
      }
    })
  }

  remove(id: string): Promise<boolean> {
    return this.change((bookmarks) => {
      const kept = bookmarks.filter((entry) => entry.id !== id)
      const removed = kept.length !== bookmarks.length
      return { bookmarks: removed ? kept : bookmarks, result: removed }
    })
  }

  private async change<T>(
    next: (bookmarks: readonly MessageBookmark[]) => {
      bookmarks: readonly MessageBookmark[]
      result: T
    }
  ): Promise<T> {
    let changed = false
    const result = await runKeyedSerializedOperation(this.queue, this.path, async () => {
      const before = await this.load()
      const after = next(before)
      if (after.bookmarks !== before) {
        await this.write(after.bookmarks)
        this.saved = after.bookmarks
        changed = true
      }
      return after.result
    })
    if (changed) {
      for (const listener of this.listeners) {
        listener()
      }
    }
    return result
  }

  private async load(): Promise<readonly MessageBookmark[]> {
    this.saved ??= await this.read()
    return this.saved
  }

  private async read(): Promise<readonly MessageBookmark[]> {
    let text: string
    try {
      text = await readFile(this.path, 'utf8')
    } catch (error) {
      if (isMissingFile(error)) {
        return []
      }
      // Reading as empty here would let the next change overwrite every bookmark.
      throw error
    }
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      json = null
    }
    const file = FileSchema.safeParse(json)
    if (!file.success) {
      await rename(this.path, `${this.path}.corrupt-${Date.now()}`)
      return []
    }
    if (file.data.version > FILE_VERSION) {
      throw new MessageBookmarkError(
        'bookmarks_newer_version',
        'These bookmarks were saved by a newer Orca. Update Orca to use them.'
      )
    }
    const bookmarks = file.data.bookmarks.flatMap((entry) => {
      const bookmark = MessageBookmarkSchema.safeParse(entry)
      return bookmark.success ? [bookmark.data] : []
    })
    const dropped = file.data.bookmarks.length - bookmarks.length
    if (dropped > 0) {
      this.dropsEntries = true
      console.warn(`[message-bookmarks] ${dropped} saved bookmark(s) could not be read`)
    }
    return bookmarks
  }

  private async write(bookmarks: readonly MessageBookmark[]): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true })
    if (this.dropsEntries) {
      await copyFile(this.path, `${this.path}.corrupt-${Date.now()}`).catch((error: unknown) => {
        if (!isMissingFile(error)) {
          throw error
        }
      })
      this.dropsEntries = false
    }
    await writeFileDurable(
      durableWriteTempPath(this.path),
      this.path,
      `${JSON.stringify({ version: FILE_VERSION, bookmarks }, null, 2)}\n`,
      0o600
    )
  }
}

let store: MessageBookmarkStore | null = null

export function messageBookmarkStore(): MessageBookmarkStore {
  store ??= new MessageBookmarkStore(join(getCanonicalUserDataPath(), MESSAGE_BOOKMARKS_FILE))
  return store
}

export function useMessageBookmarkStoreForTests(next: MessageBookmarkStore | null): void {
  store = next
}
