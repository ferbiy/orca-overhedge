// Overhedge: upstream 1.4.315 (#72446) lets a paired client update a Linux package's serve from
// official Orca releases, which would replace the fork's server. The fork's package serve stays
// manual, as it was in 1.4.311; server tarballs and managed slots keep upstream's behavior.
import { setRemoteServerUpdaterUnavailable } from '../../runtime/hosts/management/remote-server-updater'
import {
  classifyStandaloneOrcadInstall,
  configureOrcadRemoteUpdaterForLaunch
} from './orcad-remote-updater-eligibility'

export async function configureOrcadRemoteUpdaterOutsideForkPackage(
  ...args: Parameters<typeof configureOrcadRemoteUpdaterForLaunch>
): Promise<boolean> {
  const [launch, options] = args
  const kind = launch.managed
    ? 'none'
    : await classifyStandaloneOrcadInstall(options.installRoot, options.userDataPath).catch(
        () => 'none'
      )
  if (kind !== 'package-template') {
    return configureOrcadRemoteUpdaterForLaunch(...args)
  }
  setRemoteServerUpdaterUnavailable('updater-unavailable', { manualOnly: true })
  return false
}
