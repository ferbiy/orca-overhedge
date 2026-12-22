// Overhedge: the fork's own update check (never upstream's updater, whose releaseUpdatesAllowed()
// stays false for fork builds). One host answers for itself, so a paired client shows a server's
// notice and never installs there. See OVERHEDGE.md, "Fork self-update".

export const OVERHEDGE_SELF_UPDATE_STATUS_METHOD = 'overhedge.selfUpdate.status'
export const OVERHEDGE_SELF_UPDATE_PREFS_METHOD = 'overhedge.selfUpdate.setPrefs'
export const OVERHEDGE_SELF_UPDATE_INSTALL_METHOD = 'overhedge.selfUpdate.install'

/** The desktop package's fork version, which `orca serve` hands orcad: orcad's own names no build. */
export const OVERHEDGE_SERVE_APP_VERSION_ENV = 'ORCA_OVERHEDGE_APP_VERSION'

/** How this host can take a new build: replace the app itself, or only say one exists. */
export type OverhedgeSelfUpdateInstallKind = 'mac-app' | 'appimage' | 'notice-only'

export type OverhedgeSelfUpdateNoticeReason =
  | 'server'
  | 'deb'
  | 'no-build-for-platform'
  | 'translocated'
  | 'unpackaged'

export type OverhedgeSelfUpdateRelease = {
  tag: string
  build: number
  base: string
  title: string
  notes: string
  url: string
  publishedAt: string | null
  assetName: string | null
  assetSize: number | null
  releasesBehind: number
}

export type OverhedgeSelfUpdateInstallState =
  | { state: 'idle' }
  | { state: 'downloading'; tag: string; percent: number }
  | { state: 'verifying'; tag: string }
  | { state: 'ready'; tag: string }
  | { state: 'restarting'; tag: string }
  | { state: 'error'; tag: string; message: string }

export type OverhedgeSelfUpdateStatus = {
  version: 1
  /** False on official Orca and dev builds: every control hides. */
  forkBuild: boolean
  currentVersion: string
  currentBuild: number | null
  checkEnabled: boolean
  autoInstall: boolean
  installKind: OverhedgeSelfUpdateInstallKind
  noticeReason: OverhedgeSelfUpdateNoticeReason | null
  lastCheckedAt: number | null
  checking: boolean
  checkError: string | null
  available: OverhedgeSelfUpdateRelease | null
  install: OverhedgeSelfUpdateInstallState
}

export type OverhedgeSelfUpdateInstallResult =
  | { ok: true }
  | { ok: false; reason: 'working-agents'; workingAgents: number }
  | { ok: false; reason: 'not-installable' | 'no-update' | 'busy' | 'failed'; message: string }
