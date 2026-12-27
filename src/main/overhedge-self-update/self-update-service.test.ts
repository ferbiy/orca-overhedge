import { describe, expect, it, vi } from 'vitest'
import type { ForkRelease } from '../../shared/overhedge-self-update/fork-release-selection'
import type { OverhedgeSelfUpdateInstaller } from './self-update-installer-slot'
import { OverhedgeSelfUpdateService } from './self-update-service'

const RELEASE: ForkRelease = {
  tag: 'v1.4.316-overhedge.83',
  name: 'Orca 1.4.316 + Overhedge (build 83)',
  body: '',
  htmlUrl: 'https://example.test/83',
  publishedAt: null,
  draft: false,
  prerelease: false,
  assets: [
    {
      name: 'Orca-1.4.316_overhedge.83.g0123456789-mac-arm64.zip',
      url: 'https://example.test/zip',
      size: 1
    }
  ]
}

function setup() {
  const order: string[] = []
  const launch = vi.fn(() => order.push('helper started'))
  const installer = {
    installKind: 'mac-app',
    noticeReason: null,
    assetKind: 'mac-arm64-zip',
    workingAgents: () => 0,
    log: () => {},
    stage: vi.fn(async () => ({ tag: RELEASE.tag, incoming: '/x/Orca.app', staging: '/x' })),
    prepareSwap: vi.fn(async () => launch),
    quitForUpdate: vi.fn(() => order.push('quit'))
  } satisfies OverhedgeSelfUpdateInstaller
  const service = new OverhedgeSelfUpdateService({
    fetchReleases: async () => [RELEASE],
    now: () => 0,
    version: () => '1.4.316+overhedge.82.gbc40e1d75f',
    userData: () => null,
    platform: 'darwin',
    installer: () => installer
  })
  return { service, installer, launch, order }
}

describe('fork self-update service', () => {
  it('starts the auto-install helper synchronously inside the quit hook', async () => {
    const { service, installer, launch } = setup()
    await service.setPrefs({ autoInstall: true })
    await service.status('now')
    // The helper is written while Orca runs, never during the quit.
    await vi.waitFor(() => expect(service.autoInstallReady()).toBe(true))
    expect(installer.prepareSwap).toHaveBeenCalledWith(expect.anything(), { relaunch: false })
    expect(launch).not.toHaveBeenCalled()
    // Electron's will-quit does not wait for promises: the start must happen in this call.
    service.installStagedOnQuit()
    expect(launch).toHaveBeenCalledTimes(1)
  })

  it('does nothing on quit with auto-install off', async () => {
    const { service, installer, launch } = setup()
    await service.status('now')
    service.installStagedOnQuit()
    expect(installer.prepareSwap).not.toHaveBeenCalled()
    expect(launch).not.toHaveBeenCalled()
  })

  it('starts the helper before it quits on Update and restart', async () => {
    const { service, installer, order } = setup()
    await service.status('now')
    expect(await service.install({ tag: RELEASE.tag })).toEqual({ ok: true })
    await vi.waitFor(() => expect(installer.quitForUpdate).toHaveBeenCalled())
    expect(installer.prepareSwap).toHaveBeenCalledWith(expect.anything(), { relaunch: true })
    expect(order).toEqual(['helper started', 'quit'])
  })
})
