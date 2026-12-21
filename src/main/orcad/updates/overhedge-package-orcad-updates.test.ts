import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  closeRemoteServerUpdater,
  getRemoteServerUpdaterSnapshot,
  isRemoteServerUpdaterConfigured,
  resetRemoteServerUpdaterForTests
} from '../../runtime/hosts/management/remote-server-updater'
import { refuseOfficialOrcadUpdates } from './overhedge-package-orcad-updates'

let root = ''
beforeEach(async () => {
  resetRemoteServerUpdaterForTests()
  root = await mkdtemp(join(tmpdir(), 'overhedge-orcad-updates-'))
})
afterEach(async () => {
  await closeRemoteServerUpdater()
  resetRemoteServerUpdaterForTests()
  await rm(root, { recursive: true, force: true })
})

// A Node server tarball is the install kind upstream's updater serves from official releases.
it('refuses official orcad updates on an install upstream would update', async () => {
  await mkdir(join(root, 'orca-server', 'bin'), { recursive: true })
  await mkdir(join(root, 'orca-server', 'orcad'))
  await writeFile(join(root, 'orca-server', 'bin', 'orca-ide'), '#!/bin/sh\n')
  await writeFile(
    join(root, 'orca-server', 'VERSION'),
    'orca 1.4.316\norcad 0.1.0+aaaaaaaaaaaa\ntarget linux-x64-glibc\nnode 24.1.0\n'
  )
  const configured = await refuseOfficialOrcadUpdates(
    { platform: 'linux', arch: 'x64', supervisorOwned: true, supervised: true, managed: false },
    {
      userDataPath: join(root, 'data'),
      installRoot: join(root, 'orca-server', 'orcad'),
      getShutdownTrigger: () => null
    }
  )
  expect(configured).toBe(false)
  expect(isRemoteServerUpdaterConfigured()).toBe(false)
  expect((await getRemoteServerUpdaterSnapshot('rt')).support).toEqual({
    installMode: 'unsupported-headless-serve',
    automatic: false,
    reason: 'updater-unavailable',
    manualOnly: true
  })
})
