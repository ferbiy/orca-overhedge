// Overhedge: the desktop app's side of the fork self-update. macOS (ad-hoc signed, so no Squirrel)
// and a Linux AppImage replace themselves; a .deb desktop app only shows the notice. Main's IPC
// setup calls provideOverhedgeSelfUpdateInstaller once; the heavy parts load on first use.
import { app } from 'electron'
import { spawnProcess } from '@orca/process-host'
import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { AgentStatusIpcPayload } from '#shared/agent-status/contracts/agent-status-ipc-payload'
import type { ForkUpdateAssetKind } from '#shared/overhedge-self-update/fork-release-selection'
import type {
  OverhedgeSelfUpdateInstallKind,
  OverhedgeSelfUpdateNoticeReason
} from '#shared/overhedge-self-update/self-update-contract'
import { hasWorkingUpdateAgents } from '../updater/lifecycle/update-agent-activity'
import { setStartupUpdateInstallInProgress } from '../updater/updater-service-slot'
import {
  provideSelfUpdateInstaller,
  runSelfUpdateQuitHook,
  type StagedForkUpdate
} from './self-update-installer-slot'

const QUIT_GRACE_MS = 90_000
const LOG_FILE = 'overhedge-self-update.log'

type Target =
  | { installKind: 'mac-app'; mode: 'mac'; current: string; stagingRoot: string }
  | { installKind: 'appimage'; mode: 'appimage'; current: string; stagingRoot: string }

type Detected = {
  installKind: OverhedgeSelfUpdateInstallKind
  noticeReason: OverhedgeSelfUpdateNoticeReason | null
  assetKind: ForkUpdateAssetKind | null
  target: Target | null
}

function notice(
  noticeReason: OverhedgeSelfUpdateNoticeReason,
  assetKind: ForkUpdateAssetKind | null
): Detected {
  return { installKind: 'notice-only', noticeReason, assetKind, target: null }
}

/** No file system calls: this runs during startup. Write access is checked when staging. */
export function detectSelfUpdateTarget(input: {
  platform: NodeJS.Platform
  arch: string
  packaged: boolean
  exe: string
  appImage: string | undefined
}): Detected {
  const { platform, arch } = input
  if (platform === 'darwin') {
    const assetKind: ForkUpdateAssetKind | null = arch === 'arm64' ? 'mac-arm64-zip' : null
    const bundle = resolve(input.exe, '..', '..', '..')
    if (!input.packaged || !bundle.endsWith('.app')) {
      return notice('unpackaged', assetKind)
    }
    if (!assetKind) {
      return notice('no-build-for-platform', null)
    }
    if (bundle.includes('/AppTranslocation/')) {
      return notice('translocated', assetKind)
    }
    // Next to the app, so the swap is a rename on one file system and can never leave half a bundle.
    const stagingRoot = join(dirname(bundle), '.orca-overhedge-update')
    return {
      installKind: 'mac-app',
      noticeReason: null,
      assetKind,
      target: { installKind: 'mac-app', mode: 'mac', current: bundle, stagingRoot }
    }
  }
  if (platform === 'linux') {
    if (!input.appImage) {
      return notice(input.packaged ? 'deb' : 'unpackaged', 'linux-amd64-deb')
    }
    if (arch !== 'x64') {
      return notice('no-build-for-platform', null)
    }
    // Next to the AppImage, so the final move is a rename on the same file system.
    const stagingRoot = join(dirname(input.appImage), '.orca-overhedge-update')
    return {
      installKind: 'appimage',
      noticeReason: null,
      assetKind: 'linux-x64-appimage',
      target: { installKind: 'appimage', mode: 'appimage', current: input.appImage, stagingRoot }
    }
  }
  return notice('no-build-for-platform', null)
}

function logPath(): string {
  return join(app.getPath('logs'), LOG_FILE)
}

function log(line: string): void {
  const path = logPath()
  void mkdir(dirname(path), { recursive: true })
    .then(() => appendFile(path, `${new Date().toISOString()} [app] ${line}\n`))
    .catch(() => {})
}

let provided = false

export function provideOverhedgeSelfUpdateInstaller(runtime: {
  parts: {
    host: { getAgentStatusSnapshotFn?: (() => readonly AgentStatusIpcPayload[]) | null }
  }
}): void {
  if (provided) {
    return
  }
  provided = true
  let detected: Detected
  try {
    detected = detectSelfUpdateTarget({
      platform: process.platform,
      arch: process.arch,
      packaged: app.isPackaged,
      exe: app.getPath('exe'),
      appImage: process.env.APPIMAGE
    })
  } catch {
    // No Electron app paths (unit tests): no installer, so the host only shows notices.
    return
  }
  const target = detected.target
  provideSelfUpdateInstaller({
    installKind: detected.installKind,
    noticeReason: detected.noticeReason,
    assetKind: detected.assetKind,
    workingAgents: () =>
      (runtime.parts.host.getAgentStatusSnapshotFn?.() ?? []).filter((row) =>
        hasWorkingUpdateAgents([row])
      ).length,
    log,
    stage: async (release, asset, onProgress) => {
      if (!target) {
        throw new Error('This Orca does not install updates itself.')
      }
      const { stageForkUpdate } = await import('./fork-update-stage')
      return await stageForkUpdate({ target, release, asset, onProgress, log })
    },
    prepareSwap: async (staged: StagedForkUpdate, options) => {
      if (!target) {
        throw new Error('This Orca does not install updates itself.')
      }
      const { writeForkSwapScript } = await import('./fork-update-stage')
      const { script, args } = await writeForkSwapScript({
        mode: target.mode,
        pid: process.pid,
        current: target.current,
        incoming: staged.incoming,
        dataDir: app.getPath('userData'),
        backupRoot: join(app.getPath('home'), 'orca', 'backups'),
        logFile: logPath(),
        staging: staged.staging,
        relaunch: options.relaunch
      })
      return () => {
        const child = spawnProcess({
          program: '/bin/bash',
          args: [script, ...args],
          cwd: staged.staging,
          env: process.env,
          detached: true,
          stdio: 'ignore'
        })
        child.unref()
        log(`started the swap helper (pid ${child.pid ?? '?'}) for ${staged.tag}`)
      }
    },
    quitForUpdate: () => {
      // Quit as an update does: terminals stay with their host and chats resume afterwards.
      setStartupUpdateInstallInProgress(true)
      setTimeout(() => {
        setStartupUpdateInstallInProgress(false)
        log('Orca did not quit; the helper still waits for it')
        void import('./self-update-host-service').then(({ getOverhedgeSelfUpdateService }) =>
          getOverhedgeSelfUpdateService().restartAbandoned(
            'Orca did not quit. Quit Orca to finish the update; it reopens on the new build.'
          )
        )
      }, QUIT_GRACE_MS)
      app.quit()
    }
  })
  app.on('will-quit', runSelfUpdateQuitHook)
}
