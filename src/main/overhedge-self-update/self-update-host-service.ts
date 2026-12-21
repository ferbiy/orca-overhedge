// Overhedge: this host's one fork self-update service, wired to its app environment, the GitHub
// feed and the desktop installer slot (none on orca serve and orcad). See self-update-service.ts.
import {
  getAppEnvironment,
  hasAppEnvironment
} from '../../shared/app-lifecycle/app-environment'
import { fetchForkReleases } from './fork-release-feed'
import { getSelfUpdateInstaller, setSelfUpdateQuitHook } from './self-update-installer-slot'
import { OverhedgeSelfUpdateService } from './self-update-service'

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
