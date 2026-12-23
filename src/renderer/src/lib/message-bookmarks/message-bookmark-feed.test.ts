import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  advanceRuntimeEnvironmentConnectionGeneration,
  clearRuntimeEnvironmentConnectionGenerations
} from '@/store/slices/runtime-status/runtime-status-connection-generation'
import type { RuntimeRpcSubscriptionHandlers } from '@/runtime/rpc/subscriptions/runtime-rpc-subscribe'
import { MessageBookmarkFeed } from './message-bookmark-feed'

const streams = vi.hoisted((): { opened: RuntimeRpcSubscriptionHandlers[] } => ({ opened: [] }))
vi.mock('@/runtime/rpc/subscriptions/runtime-rpc-subscribe', () => ({
  subscribeRuntimeRpc: async (
    _target: unknown,
    _method: string,
    _params: unknown,
    handlers: RuntimeRpcSubscriptionHandlers
  ) => {
    streams.opened.push(handlers)
    return { unsubscribe: () => {} }
  }
}))

const mountRow = (feed: MessageBookmarkFeed) => feed.subscribe(() => {})

beforeEach(() => {
  vi.useFakeTimers()
  streams.opened = []
})
afterEach(() => {
  vi.useRealTimers()
  clearRuntimeEnvironmentConnectionGenerations()
})

it('waits out the retry delay however many rows mount, then asks once', async () => {
  const feed = new MessageBookmarkFeed({ kind: 'environment', environmentId: 'e' })
  const first = mountRow(feed)
  streams.opened[0]!.onClose()
  mountRow(feed)
  mountRow(feed)
  expect(streams.opened).toHaveLength(1)

  await vi.advanceTimersByTimeAsync(4_900)
  first()
  mountRow(feed)
  expect(streams.opened).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(200)
  expect(streams.opened).toHaveLength(2)
})

it('keeps the delay when the last row leaves and another mounts', async () => {
  const feed = new MessageBookmarkFeed({ kind: 'environment', environmentId: 'e' })
  const leave = mountRow(feed)
  streams.opened[0]!.onClose()
  leave()
  await vi.advanceTimersByTimeAsync(1_000)
  mountRow(feed)
  expect(streams.opened).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(4_100)
  expect(streams.opened).toHaveLength(2)
})

it('asks a host without bookmarks again only on a new connection', async () => {
  const feed = new MessageBookmarkFeed({ kind: 'environment', environmentId: 'e' })
  mountRow(feed)
  streams.opened[0]!.onError({ code: 'method_not_found', message: 'Unknown method' })
  mountRow(feed)
  await vi.advanceTimersByTimeAsync(60_000)
  mountRow(feed)
  expect(streams.opened).toHaveLength(1)
  expect(feed.read().status).toBe('unsupported')

  advanceRuntimeEnvironmentConnectionGeneration('e')
  mountRow(feed)
  expect(streams.opened).toHaveLength(2)
})
