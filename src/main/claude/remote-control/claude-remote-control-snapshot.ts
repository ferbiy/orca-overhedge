// overhedge: a chat's Remote Control as the header button shows it (`agentSession.remoteControl`).
// Kept apart from the registry so that file stays small. See OVERHEDGE.md, "Remote Control button".
import type { OverhedgeRemoteControlState } from '../../../shared/rpc-contract/overhedge-remote-control-params'

/** The registry's per-chat fields the snapshot reads (connections compared by identity). */
export type RemoteControlSnapshotSource = {
  connection?: object
  enabledOn?: object
  wanted: boolean
  name?: string
  url?: string
  toggling: number
  togglingTo?: 'on' | 'off'
  lastError?: string
}

export function remoteControlSnapshot(
  state: RemoteControlSnapshotSource | undefined
): OverhedgeRemoteControlState {
  if (!state) {
    return { state: 'no-child' }
  }
  const named = state.name === undefined ? {} : { name: state.name }
  if (state.toggling > 0) {
    return { state: 'starting', pending: state.togglingTo ?? 'on', ...named }
  }
  if (!state.connection) {
    return { state: 'no-child', ...(state.wanted ? { wanted: true } : {}), ...named }
  }
  if (state.wanted && state.enabledOn === state.connection) {
    return { state: 'on', ...(state.url ? { url: state.url } : {}), ...named }
  }
  if (state.wanted) {
    // A new child the registry is turning Remote Control back on for.
    return { state: 'starting', pending: 'on', ...named }
  }
  return state.lastError ? { state: 'error', error: state.lastError, ...named } : { state: 'off' }
}
