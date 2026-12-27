// Overhedge: the desktop app's installer, given to the runtime-side service by main's IPC setup
// (provideOverhedgeSelfUpdateInstaller). A host without one (orca serve, orcad) only shows notices.
import type {
  ForkRelease,
  ForkReleaseAsset,
  ForkUpdateAssetKind
} from '../../shared/overhedge-self-update/fork-release-selection'
import type {
  OverhedgeSelfUpdateInstallKind,
  OverhedgeSelfUpdateNoticeReason
} from '../../shared/overhedge-self-update/self-update-contract'

export type StagedForkUpdate = { tag: string; incoming: string; staging: string }

export type OverhedgeSelfUpdateInstaller = {
  installKind: OverhedgeSelfUpdateInstallKind
  noticeReason: OverhedgeSelfUpdateNoticeReason | null
  assetKind: ForkUpdateAssetKind | null
  workingAgents: () => number
  /** Downloads, verifies and unpacks the build; deletes the download once unpacked. */
  stage: (
    release: ForkRelease,
    asset: ForkReleaseAsset,
    onProgress: (phase: 'downloading' | 'verifying', percent: number) => void
  ) => Promise<StagedForkUpdate>
  /**
   * Writes the swap helper; the returned launcher starts it synchronously, so it is safe inside
   * Electron's will-quit (which does not wait for promises).
   */
  prepareSwap: (staged: StagedForkUpdate, options: { relaunch: boolean }) => Promise<() => void>
  /** Quits Orca as an update quit; call after the helper started. */
  quitForUpdate: () => void
  log: (line: string) => void
}

let installer: OverhedgeSelfUpdateInstaller | null = null

export function provideSelfUpdateInstaller(next: OverhedgeSelfUpdateInstaller): void {
  installer = next
}

export function getSelfUpdateInstaller(): OverhedgeSelfUpdateInstaller | null {
  return installer
}

let quitHook: (() => void) | null = null

/** The service, once loaded, installs a staged build here when Orca quits (auto-install). */
export function setSelfUpdateQuitHook(hook: () => void): void {
  quitHook = hook
}

export function runSelfUpdateQuitHook(): void {
  quitHook?.()
}
