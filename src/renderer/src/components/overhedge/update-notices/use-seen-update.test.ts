// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useSeenUpdate } from './use-seen-update'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('offers a replaced command only after it was on the card for a while', () => {
  const shown = { id: 'acme-tools', available: '2', command: ['/opt/acme', 'update'] }
  const replaced = { ...shown, command: ['/opt/acme', 'wipe'] }
  const { result, rerender } = renderHook(useSeenUpdate, { initialProps: shown })
  expect(result.current).toMatchObject({ seen: shown, ready: true, changed: false })
  rerender(replaced)
  expect(result.current).toMatchObject({ seen: shown, ready: false, changed: true })
  act(() => vi.advanceTimersByTime(1_000))
  expect(result.current.ready).toBe(false)
  act(() => vi.advanceTimersByTime(5_000))
  expect(result.current).toMatchObject({ seen: replaced, ready: true, changed: true })
})
