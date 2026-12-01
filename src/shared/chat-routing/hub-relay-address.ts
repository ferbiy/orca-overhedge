// Overhedge: the address a server's agent writes to have the desktop relay its mail to a chat on
// another server the desktop is paired with (routing.md section 2.2, case 4). See OVERHEDGE.md,
// "Chat send limits and hub relay".
//
// It travels as the `--to` of an ordinary `orchestration send --on-client <computer>` ask, so the
// sending server needs no change: any server whose `--on-client` takes the address queues it for the
// desktop, and only a desktop with the hub relay reads it. Form:
//
//   hub-relay:<server>/<target>[;until=<epoch ms>]
//
// `<server>` is the desktop's own name or environment id for the target server, `<target>` the chat
// (`orca_session_id:<id>`) or terminal (`term_...`) there, and `until` how long a queued send may
// wait (`--queue`); without it, a send the desktop cannot deliver at once is refused.

export const HUB_RELAY_ADDRESS_PREFIX = 'hub-relay:'

/** How long `--queue` keeps a send waiting for the hub or the target server. */
export const HUB_RELAY_QUEUE_TTL_MS = 24 * 60 * 60_000

export type HubRelayAddress = {
  /** The target server as the desktop names it (its name or environment id). */
  server: string
  /** `orca_session_id:<id>` or `term_...` on that server. */
  target: string
  /** Epoch ms after which the send expires; absent for a send that must go now. */
  until?: number
}

const TARGET = /^(orca_session_id:[A-Za-z0-9_-]{1,200}|term_[A-Za-z0-9_-]{1,200})$/

export function isHubRelayAddress(to: string | null | undefined): boolean {
  return typeof to === 'string' && to.startsWith(HUB_RELAY_ADDRESS_PREFIX)
}

export function formatHubRelayAddress(address: HubRelayAddress): string {
  const until = address.until === undefined ? '' : `;until=${Math.floor(address.until)}`
  return `${HUB_RELAY_ADDRESS_PREFIX}${address.server}/${address.target}${until}`
}

export type HubRelayAddressParse =
  | { ok: true; address: HubRelayAddress }
  | { ok: false; code: 'invalid_argument' | 'too_many_hops'; message: string }

/** Reads a relay address; a relay naming another relay is refused (a relayed item is never relayed
 *  again), as is anything that is not one chat or terminal on one server. */
export function parseHubRelayAddress(to: string): HubRelayAddressParse {
  if (!isHubRelayAddress(to)) {
    return { ok: false, code: 'invalid_argument', message: `${to} is not a hub relay address.` }
  }
  const rest = to.slice(HUB_RELAY_ADDRESS_PREFIX.length)
  if (rest.includes(HUB_RELAY_ADDRESS_PREFIX)) {
    return {
      ok: false,
      code: 'too_many_hops',
      message:
        'A relayed message is never relayed again: it goes at most sender \u2192 hub \u2192 target.'
    }
  }
  const [head = '', ...options] = rest.split(';')
  const slash = head.indexOf('/')
  const server = slash > 0 ? head.slice(0, slash).trim() : ''
  const target = slash > 0 ? head.slice(slash + 1).trim() : ''
  if (!server || server.length > 256 || !TARGET.test(target)) {
    return {
      ok: false,
      code: 'invalid_argument',
      message:
        'A hub relay names one server and one chat or terminal there: hub-relay:<server>/<orca_session_id:...|term_...>.'
    }
  }
  let until: number | undefined
  for (const option of options) {
    const match = /^until=(\d{1,16})$/.exec(option.trim())
    if (!match) {
      return { ok: false, code: 'invalid_argument', message: `Unknown hub relay option ${option}.` }
    }
    until = Number(match[1])
  }
  return { ok: true, address: { server, target, ...(until !== undefined ? { until } : {}) } }
}
