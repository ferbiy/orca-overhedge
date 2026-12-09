// Overhedge: `agentSession.remoteControl`, the chat header's Remote Control button. See
// OVERHEDGE.md, "Remote Control button".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const OVERHEDGE_REMOTE_CONTROL_METHOD = 'agentSession.remoteControl'

/** As `/rc on <name>`: one line, at most 200 characters. */
export const OVERHEDGE_REMOTE_CONTROL_NAME_MAX = 200

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeRemoteControlParams = lazyZodSchema(() =>
  z.object({
    sessionId: z.string().min(1),
    action: z.enum(['status', 'enable', 'disable']),
    name: z.string().max(OVERHEDGE_REMOTE_CONTROL_NAME_MAX).optional()
  })
)

export type OverhedgeRemoteControlAction = 'status' | 'enable' | 'disable'

/** The chat's Remote Control as the host's registry knows it.
 *  - `no-child`: the chat's Claude process is not running (`wanted`: it turns back on when it starts);
 *  - `starting`: a toggle is queued or running (`pending` says which way), or a restarted Claude
 *    is being turned back on;
 *  - `on`: Claude enabled Remote Control (not that a phone is connected);
 *  - `error`: the last toggle failed and Remote Control is off. */
export type OverhedgeRemoteControlState =
  | { state: 'off' }
  | { state: 'no-child'; wanted?: true; name?: string }
  | { state: 'starting'; pending: 'on' | 'off'; name?: string }
  | { state: 'on'; url?: string; name?: string }
  | { state: 'error'; error: string; name?: string }

export type OverhedgeRemoteControlAnswer = OverhedgeRemoteControlState & {
  /** The Claude account the chat's Claude runs on (an Orca-managed account's label); the phone
   *  must be signed into the same one. Absent when the host has no managed accounts. */
  account?: string
}
