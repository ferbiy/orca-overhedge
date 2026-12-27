// Overhedge: this computer's `overhedge.team.*` methods, which the Team panel calls. They keep the
// team server entries and relay to each team server's three team access methods; nothing else.
// See OVERHEDGE.md, "Team orchestrators".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { TEAM_LIMITS } from '../overhedge-team/team-contract'

export const OVERHEDGE_TEAM_METHODS = {
  servers: 'overhedge.team.servers',
  addServer: 'overhedge.team.addServer',
  removeServer: 'overhedge.team.removeServer',
  status: 'overhedge.team.status',
  thread: 'overhedge.team.thread',
  send: 'overhedge.team.send'
} as const

export type OverhedgeTeamServer = {
  id: string
  server: string
  person: string
  endpoint: string
}

const serverId = () => z.string().uuid()

export const OverhedgeTeamServersParams = lazyZodSchema(() => z.object({}))
export const OverhedgeTeamAddServerParams = lazyZodSchema(() =>
  z.object({ accessText: z.string().min(1).max(8_192) })
)
export const OverhedgeTeamRemoveServerParams = lazyZodSchema(() => z.object({ id: serverId() }))
export const OverhedgeTeamStatusParams = lazyZodSchema(() => z.object({ id: serverId() }))
export const OverhedgeTeamThreadParams = lazyZodSchema(() =>
  z.object({ id: serverId(), routeId: z.string().min(1).max(64) })
)
export const OverhedgeTeamSendParams = lazyZodSchema(() =>
  z.object({
    id: serverId(),
    routeId: z.string().min(1).max(64),
    text: z
      .string()
      .min(1)
      .max(TEAM_LIMITS.maxMessageChars * 2),
    clientMessageId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/)
  })
)

/** A team server's answer, or why there is none (offline, refused, too old). */
export type OverhedgeTeamCall<T> =
  | { ok: true; result: T }
  | { ok: false; code: string; message: string }
