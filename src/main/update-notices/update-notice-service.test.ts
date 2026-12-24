import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { expect, it } from 'vitest'
import type { UpdateRunTerminals } from './update-notice-run-terminal'
import { UpdateNoticeService } from './update-notice-service'

it('tells its listeners while a tool keeps writing without a pause', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-update-service-'))
  const folder = join(root, 'notices')
  await mkdir(folder, { mode: 0o700 })
  const put = async (available: string): Promise<void> => {
    const notice = {
      schema: 1,
      id: 'acme-tools',
      name: 'Acme Tools',
      installed: '1',
      available,
      updateAvailable: true,
      important: false,
      notes: ''
    }
    await writeFile(join(folder, '.new'), JSON.stringify(notice), { mode: 0o600 })
    await rename(join(folder, '.new'), join(folder, 'acme-tools.json'))
  }
  await put('first')
  const seen = new Set<string | undefined>()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: nothing runs here.
  const terminals = {} as UpdateRunTerminals
  const stop = new UpdateNoticeService(folder, join(root, 'runs')).subscribe(
    terminals,
    ({ tools }) => seen.add(tools[0]?.available)
  )
  await expect.poll(() => seen.has('first')).toBe(true)
  for (let write = 0; write < 150 && seen.size < 3; write += 1) {
    await put(`write ${write}`)
    await delay(20)
  }
  stop()
  await rm(root, { recursive: true, force: true })
  expect(seen.size).toBeGreaterThanOrEqual(3)
})
