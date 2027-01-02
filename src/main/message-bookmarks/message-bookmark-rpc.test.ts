import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { eraseRpcMethods } from '../runtime/rpc/core'
import { MESSAGE_BOOKMARK_METHODS } from './message-bookmark-rpc'
import { MessageBookmarkStore, useMessageBookmarkStoreForTests } from './message-bookmark-store'

const chat = vi.hoisted(() => ({
  conversations: new Map<string, unknown>(),
  items: new Map<string, unknown>()
}))
vi.mock(
  '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate',
  () => ({
    requireInstalledStructuredHost: async () => ({
      deps: { store: { getConversation: (id: string) => chat.conversations.get(id) ?? null } },
      historyItem: async (_id: string, itemId: string) => chat.items.get(itemId) ?? null
    })
  })
)

let folder: string
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'orca-bookmarks-rpc-'))
  useMessageBookmarkStoreForTests(new MessageBookmarkStore(join(folder, 'bookmarks.json')))
  chat.conversations.set('s', { provider: 'claude', location: { workspaceId: 'w' } })
  chat.items.set('m', {
    itemId: 'm',
    sequence: 7,
    body: {
      kind: 'message',
      role: 'user',
      blocks: [
        { type: 'text', text: '> Replying to my earlier message:\n> x\n\n## The **plan**\nmore' }
      ]
    }
  })
})
afterEach(async () => {
  useMessageBookmarkStoreForTests(null)
  chat.conversations.clear()
  chat.items.clear()
  await rm(folder, { recursive: true, force: true })
})

function call(name: string, params: unknown, ctx: object = {}, emit?: (value: unknown) => void) {
  const method = eraseRpcMethods(MESSAGE_BOOKMARK_METHODS).find((entry) => entry.name === name)
  return Reflect.apply(method!.handler, undefined, [params, ctx, emit])
}

it('sends every change to an open stream, in order, until it is released', async () => {
  const cleanups = new Map<string, () => void>()
  const release = (key: string) => {
    const cleanup = cleanups.get(key)
    cleanups.delete(key)
    cleanup?.()
  }
  const ctx = {
    runtime: {
      parts: {
        events: {
          subscriptions: {
            register: (key: string, cleanup: () => void) => cleanups.set(key, cleanup),
            cleanup: release
          }
        }
      }
    }
  }
  const frames: unknown[] = []
  const stream = call('messageBookmarks.subscribe', {}, ctx, (value) => frames.push(value))
  await vi.waitFor(() => expect(frames).toHaveLength(1))
  const { bookmark } = await call('messageBookmarks.add', { sessionId: 's', itemId: 'm' })
  await vi.waitFor(() => expect(frames).toHaveLength(2))
  expect(frames[1]).toEqual({
    bookmarks: [
      expect.objectContaining({ sessionId: 's', itemId: 'm', sequence: 7, preview: 'The plan' })
    ],
    chats: [{ sessionId: 's', workspaceId: 'w', agent: 'claude' }]
  })
  release([...cleanups.keys()][0]!)
  await stream
  await call('messageBookmarks.remove', { id: bookmark.id })
  expect(frames.slice(2)).toEqual([{ type: 'end' }])
})

it('reports a gone message and a gone chat, and refuses to bookmark a gone message', async () => {
  await call('messageBookmarks.add', { sessionId: 's', itemId: 'm' })
  chat.items.clear()
  const rewound = await call('messageBookmarks.list', { checkMessages: true })
  expect(rewound.missing).toEqual([rewound.bookmarks[0].id])
  await expect(call('messageBookmarks.add', { sessionId: 's', itemId: 'm' })).rejects.toThrow()
  chat.conversations.clear()
  const deleted = await call('messageBookmarks.list', { checkMessages: true })
  expect(deleted).toMatchObject({ chats: [], bookmarks: [{ itemId: 'm' }] })
})

it('answers that a newer version saved the bookmarks, instead of failing each read', async () => {
  await writeFile(join(folder, 'bookmarks.json'), '{"version":2,"bookmarks":[]}')
  expect(await call('messageBookmarks.list', {})).toEqual({
    bookmarks: [],
    problem: 'newer_version'
  })
})
