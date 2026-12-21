// Overhedge: `overhedge.selfUpdate.status | setPrefs | install`, this host's fork update. A paired
// client reads a server's status; install answers `not-installable` on any host without the desktop
// installer (orca serve, orcad), so a client can never update a server. See OVERHEDGE.md.
import { defineMethod } from '../runtime/rpc/core'
import {
  OVERHEDGE_SELF_UPDATE_INSTALL_METHOD,
  OVERHEDGE_SELF_UPDATE_PREFS_METHOD,
  OVERHEDGE_SELF_UPDATE_STATUS_METHOD
} from '../../shared/overhedge-self-update/self-update-contract'
import {
  OverhedgeSelfUpdateInstallParams,
  OverhedgeSelfUpdatePrefsParams,
  OverhedgeSelfUpdateStatusParams
} from '../../shared/rpc-contract/overhedge-self-update-params'
import { getOverhedgeSelfUpdateService } from './self-update-service'

export const OVERHEDGE_SELF_UPDATE_METHODS = [
  defineMethod({
    name: OVERHEDGE_SELF_UPDATE_STATUS_METHOD,
    permission: 'workspace',
    share: 'not-shared',
    params: OverhedgeSelfUpdateStatusParams,
    handler: async (params) => await getOverhedgeSelfUpdateService().status(params.check)
  }),
  defineMethod({
    name: OVERHEDGE_SELF_UPDATE_PREFS_METHOD,
    permission: 'settings-write',
    share: 'not-shared',
    params: OverhedgeSelfUpdatePrefsParams,
    handler: async (params) => await getOverhedgeSelfUpdateService().setPrefs(params)
  }),
  defineMethod({
    name: OVERHEDGE_SELF_UPDATE_INSTALL_METHOD,
    permission: 'host-admin',
    share: 'not-shared',
    params: OverhedgeSelfUpdateInstallParams,
    handler: async (params) => await getOverhedgeSelfUpdateService().install(params)
  })
]
