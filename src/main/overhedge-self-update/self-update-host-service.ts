// Overhedge: this host's one fork self-update service, wired to its app environment, the GitHub
// feed and the desktop installer slot (none on orca serve and orcad). See self-update-service.ts.
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { fetchForkReleases } from './fork-release-feed'
import { getSelfUpdateInstaller, setSelfUpdateQuitHook } from './self-update-installer-slot'
import { OverhedgeSelfUpdateService } from './self-update-service'
import { parseForkAppVersion } from '../../shared/overhedge-self-update/fork-release-selection'
import { OVERHEDGE_SERVE_APP_VERSION_ENV } from '../../shared/overhedge-self-update/self-update-contract'

function hostVersion(): string {
  let own = ''
  if (hasAppEnvironment()) {
    try {
      own = getAppEnvironment().getVersion()
    } catch {
      // Fall through to the env stamps the server bundle carries.
    }
  }
  if (parseForkAppVersion(own)) {
    return own
  }
  // orcad's own version (`0.1.0+<hash>`) names no fork build; `orca serve` passes the app's.
  const handed = process.env[OVERHEDGE_SERVE_APP_VERSION_ENV] ?? ''
  if (parseForkAppVersion(handed)) {
    return handed
  }
  return own || (process.env.ORCA_APP_VERSION ?? '')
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
