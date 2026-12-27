import { afterEach, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {} }))
vi.mock('../../crash-reporting/breadcrumbs/durable-crash-breadcrumb', () => ({
  recordDurableCrashBreadcrumb: vi.fn()
}))

import { installUncaughtExceptionQuitGuard } from './main-process-error-guards'

const before = process.listeners('uncaughtException')

afterEach(() => {
  for (const listener of process.listeners('uncaughtException')) {
    if (!before.includes(listener)) {
      process.off('uncaughtException', listener)
    }
  }
})

it('keeps the app running when a late event reaches a destroyed page, and still quits on other faults', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const quit = vi.fn()
  installUncaughtExceptionQuitGuard(quit)
  const raise = process.listeners('uncaughtException').at(-1)!

  raise(new TypeError('Object has been destroyed'), 'uncaughtException')
  expect(quit).not.toHaveBeenCalled()

  raise(new TypeError('x is not a function'), 'uncaughtException')
  expect(quit).toHaveBeenCalledTimes(1)
})
