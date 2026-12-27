// Overhedge: `overhedge.selfUpdate.status | setPrefs | install`, this host's fork update. A paired
// client reads a server's status; install answers `not-installable` on any host without the desktop
// installer (orca serve, orcad), so a client can never update a server. See OVERHEDGE.md.
import { defineMethod } from '../runtime/rpc/core'
import {
  OVERHEDGE_SELF_UPDATE_INSTALL_METHOD,
  OVERHEDGE_SELF_UPDATE_PREFS_METHOD,
  OVERHEDGE_SELF_UPDATE_STATUS_METHOD,
  type OverhedgeSelfUpdateInstallResult
} from '../../shared/overhedge-self-update/self-update-contract'
import {
  OverhedgeSelfUpdateInstallParams,
  OverhedgeSelfUpdatePrefsParams,
  OverhedgeSelfUpdateStatusParams
} from '../../shared/rpc-contract/overhedge-self-update-params'
import { getOverhedgeSelfUpdateService } from './self-update-host-service'

export const OVERHEDGE_SELF_UPDATE_METHODS = [
  defineMethod({
    name: OVERHEDGE_SELF_UPDATE_STATUS_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: OverhedgeSelfUpdateStatusParams,
    handler: async (params) => await getOverhedgeSelfUpdateService().status(params.check)
  }),
  defineMethod({
    name: OVERHEDGE_SELF_UPDATE_PREFS_METHOD,
    permission: 'settings-write',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: OverhedgeSelfUpdatePrefsParams,
    handler: async (params) => await getOverhedgeSelfUpdateService().setPrefs(params)
  }),
  defineMethod({
    name: OVERHEDGE_SELF_UPDATE_INSTALL_METHOD,
    permission: 'host-admin',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: OverhedgeSelfUpdateInstallParams,
    // Only this computer's own window installs: never a paired device or a plugin.
    handler: async (params, context): Promise<OverhedgeSelfUpdateInstallResult> =>
      context.pairedDeviceId || context.plugin
        ? {
            ok: false,
            reason: 'not-installable',
            message: 'Update Orca from the computer it runs on.'
          }
        : await getOverhedgeSelfUpdateService().install(params)
  })
]
