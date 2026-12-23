import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MESSAGE_BOOKMARKS_FILE, MessageBookmarkStore } from './message-bookmark-store'

let folder: string
let path: string

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'orca-bookmarks-'))
  path = join(folder, MESSAGE_BOOKMARKS_FILE)
})
afterEach(() => rm(folder, { recursive: true, force: true }))

const message = (itemId: string) => ({ sessionId: 's', itemId, sequence: 4, preview: 'Hello' })

describe('MessageBookmarkStore', () => {
  it('keeps every concurrent change across a restart', async () => {
    const store = new MessageBookmarkStore(path)
    const [first, again, second] = await Promise.all([
      store.add(message('a')),
      store.add(message('a')),
      store.add(message('b'))
    ])
    expect(again.id).toBe(first.id)
    await store.rename(second.id, 'Named')
    await store.remove(first.id)

    const reopened = await new MessageBookmarkStore(path).list()
    expect(reopened).toEqual([{ ...second, label: 'Named' }])
    expect(await readdir(folder)).toEqual([MESSAGE_BOOKMARKS_FILE])
  })

  it('sets an unreadable file aside instead of losing it', async () => {
    await writeFile(path, '{"version":1,"bookm')
    const store = new MessageBookmarkStore(path)
    await store.add(message('a'))
    const aside = (await readdir(folder)).find((name) => name.includes('.corrupt-'))
    expect(await readFile(join(folder, aside ?? ''), 'utf8')).toBe('{"version":1,"bookm')
  })

  it('keeps a copy of entries it cannot read before a change drops them', async () => {
    const good = { ...message('a'), id: 'good', createdAt: 1 }
    const saved = JSON.stringify({ version: 1, bookmarks: [good, { id: 'odd' }] })
    await writeFile(path, saved)
    const store = new MessageBookmarkStore(path)
    expect(await store.list()).toEqual([good])
    expect(await readdir(folder)).toEqual([MESSAGE_BOOKMARKS_FILE])
    await store.add(message('b'))
    await store.add(message('c'))
    const copies = (await readdir(folder)).filter((name) => name.includes('.corrupt-'))
    expect(copies).toHaveLength(1)
    expect(await readFile(join(folder, copies[0]!), 'utf8')).toBe(saved)
  })

  it("never writes over a newer version's file", async () => {
    const newer = '{"version":2,"bookmarks":[]}'
    await writeFile(path, newer)
    await expect(new MessageBookmarkStore(path).add(message('a'))).rejects.toThrow(/newer Orca/)
    expect(await readFile(path, 'utf8')).toBe(newer)
  })
})
