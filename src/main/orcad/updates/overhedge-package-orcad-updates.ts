// Overhedge: upstream's orcad standalone updater (#72446 and the 311 server tarball updater) only
// fetches official releases from stablyai/orca, which would replace a fork server with official
// Orca. Every fork orcad refuses it whatever the install kind; the fork's own update path
// (`src/main/overhedge-self-update/`) and a manual package install stay.
import { setRemoteServerUpdaterUnavailable } from '../../runtime/hosts/management/remote-server-updater'
import type { configureOrcadRemoteUpdaterForLaunch } from './orcad-remote-updater-eligibility'

export async function refuseOfficialOrcadUpdates(
  ...args: Parameters<typeof configureOrcadRemoteUpdaterForLaunch>
): Promise<boolean> {
  const [launch] = args
  // A desktop-managed slot is updated by its desktop redeploying its own (fork) build.
  if (!launch.managed) {
    setRemoteServerUpdaterUnavailable('updater-unavailable', { manualOnly: true })
  }
  return false
}
