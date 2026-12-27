// Overhedge: a desktop names its open chats on each pull from a paired server, next to its bot
// roster, and the server remembers the last list it heard. See OVERHEDGE.md, "Server -> Mac chat
// delivery".
//
// Desktop side: `clientChatRosterParams` (called from peer-mail-relay-hooks.ts) reports whether a
// person here lets this server's chats message the chats here and, only then, the open chats. The
// pull params are built synchronously, so the list is read in the background and each pull sends
// the latest one read (at most ROSTER_FRESH_MS old).
//
// Server side: `noteClientChatRoster` (called from `clientAskPullStarted`) keeps that list per
// paired computer, also after it disconnects, so mail for one of its chats can wait for it.
import type { z } from 'zod'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { PeerMailClientAsksPull } from '../../shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import type { OpenChatRow } from '../../shared/chat-mentions/open-chat-contracts'
import {
  CLIENT_CHAT_QUEUE_TTL_MS,
  clientChatRosterOf,
  clientChatRowsOf,
  type ClientChatRosterWire
} from '../../shared/chat-routing/client-chat-roster-contract'
import { toSafeDisplayLine } from '../../shared/text/display-text-safety'
import type { ClientAskListenerOwner } from '../runtime/orchestration/federation/client-asks/client-ask-listeners'
import { isClientChatServerAllowed } from './client-chat-grant'

// ---------------------------------------------------------------------------------------------
// Desktop side
// ---------------------------------------------------------------------------------------------

const ROSTER_FRESH_MS = 10_000

type LocalChatsReader = () => Promise<OpenChatRow[]>
type RosterCache = { rows: OpenChatRow[]; readAt: number; reading: boolean }

/** The desktop runtime a pull loop runs in, as `pairedServerPullParams` types it; the real one can
 *  also read this computer's workspaces. */
export type ClientChatDesktop = {
  bots: unknown
  getWorktreePs?: OrcaRuntimeService['getWorktreePs']
}

const rosterCaches = new WeakMap<ClientChatDesktop, RosterCache>()

type WorktreeRuntime = ClientChatDesktop & Pick<OrcaRuntimeService, 'getWorktreePs'>

function isWorktreeRuntime(runtime: ClientChatDesktop): runtime is WorktreeRuntime {
  return typeof runtime.getWorktreePs === 'function'
}

/** This desktop's own open chats, as `agent.listOpenChats` answers them. */
function defaultReader(runtime: ClientChatDesktop): LocalChatsReader | null {
  if (!isWorktreeRuntime(runtime)) {
    return null
  }
  return async () => {
    const { readLocalOpenChats } =
      await import('../runtime/rpc/methods/agent-conversations/open-chat-list-method')
    return readLocalOpenChats(runtime)
  }
}

function latestLocalChats(
  runtime: ClientChatDesktop,
  reader: LocalChatsReader | null,
  now: number
): OpenChatRow[] {
  const cache = rosterCaches.get(runtime) ?? { rows: [], readAt: 0, reading: false }
  rosterCaches.set(runtime, cache)
  if (reader && !cache.reading && now - cache.readAt >= ROSTER_FRESH_MS) {
    cache.reading = true
    void reader()
      .then((rows) => {
        cache.rows = rows
        cache.readAt = Date.now()
      })
      .catch((error: unknown) => {
        console.warn('[overhedge] Reading open chats for a paired server failed:', error)
      })
      .finally(() => {
        cache.reading = false
      })
  }
  return cache.rows
}

/** The `chats` field of this desktop's pull: always present (so the server knows this Orca can take
 *  chat mail), with the chats only when a person here allowed this server. */
export function clientChatRosterParams(
  runtime: ClientChatDesktop,
  db: OrchestrationDb,
  asks: { serverKey: string } | null | undefined,
  options: { reader?: LocalChatsReader; now?: number } = {}
): { chats?: ClientChatRosterWire } {
  if (!asks) {
    return {}
  }
  let allowed = false
  try {
    allowed = isClientChatServerAllowed(db, asks.serverKey)
  } catch (error) {
    console.warn('[overhedge] Reading the chat mail allowance failed:', error)
  }
  if (!allowed) {
    return { chats: clientChatRosterOf(false, []) }
  }
  const reader = options.reader ?? defaultReader(runtime)
  return {
    chats: clientChatRosterOf(true, latestLocalChats(runtime, reader, options.now ?? Date.now()))
  }
}

// ---------------------------------------------------------------------------------------------
// Server side
// ---------------------------------------------------------------------------------------------

export type ClientChatRosterEntry = {
  deviceId: string
  installationId: string
  /** The pairing fingerprint it pulled with: the one mail for it is queued under. */
  fingerprint: string
  name: string
  /** Its Orca sent the `chats` field: it can take mail for its chats. */
  capable: boolean
  /** A person there lets this server's chats message its chats. */
  allowed: boolean
  rows: OpenChatRow[]
  /** Wall clock of its latest pull. */
  seenAt: number
}

const rostersByOwner = new WeakMap<ClientAskListenerOwner, Map<string, ClientChatRosterEntry>>()

function rostersOf(owner: ClientAskListenerOwner): Map<string, ClientChatRosterEntry> {
  let rosters = rostersByOwner.get(owner)
  if (!rosters) {
    rosters = new Map()
    rostersByOwner.set(owner, rosters)
  }
  return rosters
}

const keyOf = (deviceId: string, installationId: string): string => `${deviceId}\0${installationId}`

/** A pull named this computer: what it said about its chats replaces what it said before. */
export function noteClientChatRoster(
  owner: ClientAskListenerOwner,
  caller: { deviceId: string; fingerprint: string },
  pull: z.infer<typeof PeerMailClientAsksPull>,
  now: number = Date.now()
): void {
  if (pull.leave) {
    return
  }
  const chats = pull.chats
  rostersOf(owner).set(keyOf(caller.deviceId, pull.installationId), {
    deviceId: caller.deviceId,
    installationId: pull.installationId,
    fingerprint: caller.fingerprint,
    name: toSafeDisplayLine(pull.name) || pull.installationId,
    capable: chats !== undefined,
    allowed: chats?.allowed === true,
    rows: chats?.allowed === true ? clientChatRowsOf(chats.rows) : [],
    seenAt: now
  })
  // Lists older than the queue's lifetime are of no use to anyone.
  for (const [key, entry] of rostersOf(owner)) {
    if (now - entry.seenAt > CLIENT_CHAT_QUEUE_TTL_MS) {
      rostersOf(owner).delete(key)
    }
  }
}

/** The list a computer gave on its latest pull, if it pulled since this Orca started. */
export function clientChatRosterFor(
  owner: ClientAskListenerOwner,
  deviceId: string,
  installationId: string
): ClientChatRosterEntry | undefined {
  return rostersOf(owner).get(keyOf(deviceId, installationId))
}

/** Every computer that named itself within the queue's lifetime, newest first. */
export function rememberedClientChatRosters(
  owner: ClientAskListenerOwner,
  now: number = Date.now()
): ClientChatRosterEntry[] {
  return [...rostersOf(owner).values()]
    .filter((entry) => now - entry.seenAt <= CLIENT_CHAT_QUEUE_TTL_MS)
    .sort((a, b) => b.seenAt - a.seenAt)
}

/** The remembered computers a `--on-client` selector names: by installation id, else by name. */
export function rememberedClientChatRostersFor(
  owner: ClientAskListenerOwner,
  selector: string,
  now: number = Date.now()
): ClientChatRosterEntry[] {
  const wanted = selector.trim()
  const all = rememberedClientChatRosters(owner, now)
  const byId = all.filter((entry) => entry.installationId === wanted)
  return byId.length > 0
    ? byId
    : all.filter((entry) => entry.name.trim().toLowerCase() === wanted.toLowerCase())
}
