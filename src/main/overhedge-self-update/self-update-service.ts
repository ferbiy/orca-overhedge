// Overhedge: the fork's update check for this host. Asks GitHub at most every few hours (only when
// someone reads the status, so an idle server makes no calls), keeps the newest newer release, and
// installs only when asked: a click, or a quit with auto-install on. Upstream's updater stays off.
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import {
  forkReleaseNotesForNotice,
  parseForkAppVersion,
  selectForkUpdate,
  type ForkRelease,
  type ForkUpdateAssetKind,
  type ForkUpdateChoice
} from '../../shared/overhedge-self-update/fork-release-selection'
import type {
  OverhedgeSelfUpdateInstallResult,
  OverhedgeSelfUpdateInstallState,
  OverhedgeSelfUpdateStatus
} from '../../shared/overhedge-self-update/self-update-contract'
import { fetchForkReleases } from './fork-release-feed'
import {
  DEFAULT_SELF_UPDATE_PREFS,
  readSelfUpdatePrefs,
  writeSelfUpdatePrefs,
  type SelfUpdatePrefs
} from './self-update-prefs'
import {
  getSelfUpdateInstaller,
  setSelfUpdateQuitHook,
  type OverhedgeSelfUpdateInstaller,
  type StagedForkUpdate
} from './self-update-installer-slot'

export const SELF_UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60_000
const SELF_UPDATE_ERROR_RETRY_MS = 30 * 60_000

export type SelfUpdateServiceDeps = {
  fetchReleases: () => Promise<ForkRelease[]>
  now: () => number
  version: () => string
  userData: () => string | null
  platform: NodeJS.Platform
  installer: () => OverhedgeSelfUpdateInstaller | null
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** A host without the desktop installer is a server (deb or tarball): it only shows notices. */
function serverAssetKind(platform: NodeJS.Platform): ForkUpdateAssetKind | null {
  return platform === 'linux' ? 'linux-amd64-deb' : platform === 'darwin' ? 'mac-arm64-zip' : null
}

export class OverhedgeSelfUpdateService {
  private prefs: SelfUpdatePrefs | null = null
  private lastCheckedAt: number | null = null
  private lastAttemptAt: number | null = null
  private checkError: string | null = null
  private checking: Promise<void> | null = null
  private choice: ForkUpdateChoice | null = null
  private installState: OverhedgeSelfUpdateInstallState = { state: 'idle' }
  private staged: StagedForkUpdate | null = null
  private staging: Promise<StagedForkUpdate> | null = null
  /** The auto-install helper, written ahead so a quit can start it synchronously. */
  private quitLauncher: { tag: string; launch: () => void } | null = null
  private restarting = false

  constructor(private readonly deps: SelfUpdateServiceDeps) {}

  private async loadPrefs(): Promise<SelfUpdatePrefs> {
    this.prefs ??= await readSelfUpdatePrefs(this.deps.userData())
    return this.prefs
  }

  private assetKind(): ForkUpdateAssetKind | null {
    const installer = this.deps.installer()
    return installer ? installer.assetKind : serverAssetKind(this.deps.platform)
  }

  private due(): boolean {
    if (this.lastAttemptAt === null) {
      return true
    }
    const wait = this.checkError ? SELF_UPDATE_ERROR_RETRY_MS : SELF_UPDATE_CHECK_INTERVAL_MS
    return this.deps.now() - this.lastAttemptAt >= wait
  }

  private check(): Promise<void> {
    this.checking ??= (async () => {
      this.lastAttemptAt = this.deps.now()
      try {
        const current = parseForkAppVersion(this.deps.version())
        if (!current) {
          return
        }
        const releases = await this.deps.fetchReleases()
        this.choice = selectForkUpdate(releases, current, this.assetKind())
        this.checkError = null
        this.lastCheckedAt = this.deps.now()
        if (this.staged && this.staged.tag !== this.choice?.release.tag) {
          this.staged = null
          this.quitLauncher = null
          this.installState = { state: 'idle' }
        }
        if ((await this.loadPrefs()).autoInstall) {
          this.stageInBackground()
        }
      } catch (error) {
        this.checkError = errorMessage(error)
      }
    })().finally(() => {
      this.checking = null
    })
    return this.checking
  }

  async status(check?: 'if-due' | 'now'): Promise<OverhedgeSelfUpdateStatus> {
    const prefs = await this.loadPrefs()
    const current = parseForkAppVersion(this.deps.version())
    if (current && (check === 'now' || (check === 'if-due' && prefs.checkEnabled && this.due()))) {
      await this.check()
    }
    const installer = this.deps.installer()
    const choice = this.choice
    return {
      version: 1,
      forkBuild: current !== null,
      currentVersion: this.deps.version(),
      currentBuild: current?.build ?? null,
      checkEnabled: prefs.checkEnabled,
      autoInstall: prefs.autoInstall,
      installKind: installer?.installKind ?? 'notice-only',
      noticeReason: installer ? installer.noticeReason : 'server',
      lastCheckedAt: this.lastCheckedAt,
      checking: this.checking !== null,
      checkError: this.checkError,
      available: choice
        ? {
            tag: choice.release.tag,
            build: choice.build,
            base: choice.base,
            title: choice.release.name,
            notes: forkReleaseNotesForNotice(choice.release.body),
            url: choice.release.htmlUrl,
            publishedAt: choice.release.publishedAt,
            assetName: choice.asset?.name ?? null,
            assetSize: choice.asset?.size ?? null,
            releasesBehind: choice.releasesBehind
          }
        : null,
      install: this.installState
    }
  }

  async setPrefs(patch: Partial<SelfUpdatePrefs>): Promise<OverhedgeSelfUpdateStatus> {
    const next = { ...DEFAULT_SELF_UPDATE_PREFS, ...(await this.loadPrefs()), ...patch }
    const userData = this.deps.userData()
    if (userData) {
      await writeSelfUpdatePrefs(userData, next)
    }
    this.prefs = next
    if (next.autoInstall) {
      this.stageInBackground()
    }
    return await this.status()
  }

  private installable(): OverhedgeSelfUpdateInstaller | null {
    const installer = this.deps.installer()
    return installer && installer.installKind !== 'notice-only' ? installer : null
  }

  private stage(
    installer: OverhedgeSelfUpdateInstaller,
    choice: ForkUpdateChoice
  ): Promise<StagedForkUpdate> {
    const tag = choice.release.tag
    if (this.staged?.tag === tag) {
      return Promise.resolve(this.staged)
    }
    const asset = choice.asset
    if (!asset) {
      return Promise.reject(new Error(`${tag} has no build for this computer`))
    }
    this.staging ??= installer
      .stage(choice.release, asset, (phase, percent) => {
        this.installState =
          phase === 'downloading'
            ? { state: 'downloading', tag, percent }
            : { state: 'verifying', tag }
      })
      .then(
        (staged) => {
          this.staged = staged
          this.installState = { state: 'ready', tag }
          installer.log(`staged ${tag} at ${staged.incoming}`)
          return staged
        },
        (error: unknown) => {
          this.installState = { state: 'error', tag, message: errorMessage(error) }
          installer.log(`staging ${tag} failed: ${errorMessage(error)}`)
          throw error
        }
      )
      .finally(() => {
        this.staging = null
      })
    return this.staging
  }

  private stageInBackground(): void {
    const installer = this.installable()
    const choice = this.choice
    if (installer && choice?.asset && !this.restarting) {
      this.stage(installer, choice)
        .then(async (staged) => {
          if (this.quitLauncher?.tag !== staged.tag) {
            const launch = await installer.prepareSwap(staged, { relaunch: false })
            this.quitLauncher = { tag: staged.tag, launch }
          }
        })
        .catch(() => {})
    }
  }

  async install(input: {
    tag: string
    restartWithWorkingAgents?: boolean
  }): Promise<OverhedgeSelfUpdateInstallResult> {
    const installer = this.installable()
    if (!installer) {
      return {
        ok: false,
        reason: 'not-installable',
        message: 'This Orca shows Overhedge updates but does not install them.'
      }
    }
    const choice = this.choice
    if (!choice || choice.release.tag !== input.tag) {
      return { ok: false, reason: 'no-update', message: `${input.tag} is not the update on offer.` }
    }
    if (!choice.asset) {
      return {
        ok: false,
        reason: 'not-installable',
        message: `${input.tag} has no build for this computer.`
      }
    }
    if (this.restarting) {
      return { ok: false, reason: 'busy', message: 'Orca is already restarting to update.' }
    }
    const workingAgents = installer.workingAgents()
    if (workingAgents > 0 && input.restartWithWorkingAgents !== true) {
      return { ok: false, reason: 'working-agents', workingAgents }
    }
    void this.stageAndRestart(installer, choice)
    return { ok: true }
  }

  private async stageAndRestart(
    installer: OverhedgeSelfUpdateInstaller,
    choice: ForkUpdateChoice
  ): Promise<void> {
    const tag = choice.release.tag
    try {
      const staged = await this.stage(installer, choice)
      const launch = await installer.prepareSwap(staged, { relaunch: true })
      this.restarting = true
      this.installState = { state: 'restarting', tag }
      launch()
      installer.quitForUpdate()
    } catch (error) {
      this.restarting = false
      this.installState = { state: 'error', tag, message: errorMessage(error) }
    }
  }

  /** True once a staged build's auto-install helper is written and a quit can start it. */
  autoInstallReady(): boolean {
    return this.quitLauncher !== null && this.quitLauncher.tag === this.staged?.tag
  }

  /**
   * Called from Electron's will-quit, which does not wait: with auto-install on, the helper written
   * when the build was staged starts here synchronously, before the process can exit.
   */
  installStagedOnQuit(): void {
    const installer = this.installable()
    const launcher = this.quitLauncher
    if (
      !installer ||
      !launcher ||
      launcher.tag !== this.staged?.tag ||
      this.restarting ||
      this.prefs?.autoInstall !== true
    ) {
      return
    }
    this.restarting = true
    installer.log(`installing ${launcher.tag} after this quit (auto-install)`)
    try {
      launcher.launch()
    } catch (error) {
      installer.log(`auto-install failed: ${errorMessage(error)}`)
    }
  }

  /** Called when the restart did not happen (a quit was refused), so the button works again. */
  restartAbandoned(message: string): void {
    const tag = this.staged?.tag ?? this.choice?.release.tag ?? ''
    this.restarting = false
    this.installState = { state: 'error', tag, message }
  }
}

function hostVersion(): string {
  if (hasAppEnvironment()) {
    try {
      return getAppEnvironment().getVersion()
    } catch {
      // Fall through to the env stamp the server bundle carries.
    }
  }
  return process.env.ORCA_APP_VERSION ?? ''
}

function hostUserData(): string | null {
  try {
    return hasAppEnvironment() ? getAppEnvironment().getPath('userData') : null
  } catch {
    return null
  }
}

let service: OverhedgeSelfUpdateService | null = null

export function getOverhedgeSelfUpdateService(): OverhedgeSelfUpdateService {
  service ??= new OverhedgeSelfUpdateService({
    fetchReleases: () => fetchForkReleases(),
    now: () => Date.now(),
    version: hostVersion,
    userData: hostUserData,
    platform: process.platform,
    installer: getSelfUpdateInstaller
  })
  const created = service
  setSelfUpdateQuitHook(() => created.installStagedOnQuit())
  return service
}
