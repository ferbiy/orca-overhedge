import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { invokePluginLinkHandler } from './plugin-link-handler-invocation'

type Args = Parameters<typeof invokePluginLinkHandler>

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('gives a slow worker start and the handler one shared 3 second deadline', async () => {
  const invokeCommand = vi.fn(async () => ({ opened: true }))
  const open = () => {
    const start = Promise.withResolvers<unknown>()
    const opened = invokePluginLinkHandler(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only pluginKey is read.
      { pluginKey: 'acme.tasks' } as Args[0],
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the handle's commands and invokeCommand are read.
      { ensure: () => start.promise } as Args[1],
      'linkHandler.task',
      {}
    )
    const started = () => start.resolve({ commands: ['linkHandler.task'], invokeCommand })
    return { opened, started }
  }

  const inTime = open()
  await vi.advanceTimersByTimeAsync(2_000)
  inTime.started()
  await expect(inTime.opened).resolves.toEqual({ opened: true })
  expect(invokeCommand).toHaveBeenCalledWith('linkHandler.task', {}, 1_000)

  const late = open()
  const refused = expect(late.opened).rejects.toThrow('did not answer linkHandler.task in time')
  await vi.advanceTimersByTimeAsync(3_000)
  await refused
  late.started()
  await vi.advanceTimersByTimeAsync(1_000)
  expect(invokeCommand).toHaveBeenCalledTimes(1)
})
