import { afterEach, expect, it, vi } from 'vitest'
import * as z from 'zod'
import { callRuntimeRpc } from '../../rpc/calls/runtime-rpc-call'
import { runtimePathsExist } from './runtime-path-existence-batch'

vi.mock('../../rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: vi.fn() }))
vi.mock('../../rpc/compatibility/runtime-capability-proof', () => ({
  runtimeEnvironmentSupportsCapability: vi.fn(async () => true),
  runtimeEnvironmentSupportsCapabilities: vi.fn(async () => [true])
}))

afterEach(() => vi.clearAllMocks())

it('asks a paired host about scratch and workspace files each in their own folder', async () => {
  const scratch = '/home/me/.config/orca/chat-scratch/0123456789abcdef0123456789abcdef'
  const files = new Set([`path:${scratch}|`, `path:${scratch}|film-a.mp4`, 'id:wt-1|notes.md'])
  vi.mocked(callRuntimeRpc).mockImplementation(async (_target, _method, params) => {
    const { worktree, relativePaths } = z
      .object({ worktree: z.string(), relativePaths: z.array(z.string()) })
      .parse(params)
    return relativePaths.map((path) => ({ exists: files.has(`${worktree}|${path}`) }))
  })
  const context = {
    settings: null,
    target: { kind: 'environment' as const, environmentId: 'env-1' },
    worktreeId: 'wt-1',
    worktreePath: '/home/me/project'
  }
  expect(
    await runtimePathsExist(context, [
      `${scratch}/`,
      '/home/me/project/film-a.mp4',
      '/home/me/project/notes.md',
      `${scratch}/film-a.mp4`
    ])
  ).toEqual([{ exists: true }, { exists: false }, { exists: true }, { exists: true }])
})
