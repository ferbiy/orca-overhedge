// Overhedge: which chat `orca chat send --to` means and how mail gets there. See OVERHEDGE.md,
// "Send to any chat by name".
import type { OpenChatRow } from '../chat-mentions/open-chat-contracts'
import { formatChatAddress, type ChatAddress } from './chat-address'
import {
  openChatKindLabel,
  type ChatDirectory,
  type ChatDirectoryHost
} from './chat-directory-contracts'

/** How the mail travels: local orchestration mail, this host's `--on <server>` peer mail, or
 *  `--on-client <computer>` to a desktop that pulls from this host (it waits here while away). */
export type ChatRoute =
  | { kind: 'local' }
  | { kind: 'paired'; on: string; environmentId: string | null }
  | { kind: 'client'; onClient: string; connected: boolean }

export type ChatCandidate = {
  /** What to pass to `--to` to pick exactly this one. */
  address: string
  name: string
  /** `workspace - host - agent`, as the @ menu tells same-named chats apart. */
  detail: string
}

export type ChatResolution =
  | {
      ok: true
      host: ChatDirectoryHost
      chat: OpenChatRow
      matchedBy: 'name' | 'title' | 'address'
      route: ChatRoute
      /** The resolved chat's full address, as `--to` takes it. */
      address: string
    }
  | {
      ok: false
      code: 'not_found' | 'ambiguous' | 'host_unknown' | 'host_ambiguous' | 'host_unreachable'
      message: string
      candidates?: ChatCandidate[]
    }

const LOCAL_ALIASES = new Set(['local', 'here', 'this'])

function same(a: string | undefined | null, b: string): boolean {
  return a !== undefined && a !== null && a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** The hosts `@<host>` names: `local`/`here`, or a host by id, environment id, `--on` value or name. */
export function matchChatHosts(directory: ChatDirectory, written: string): ChatDirectoryHost[] {
  if (LOCAL_ALIASES.has(written.trim().toLowerCase())) {
    return directory.hosts.filter((host) => host.hostId === 'local')
  }
  const exact = directory.hosts.filter(
    (host) =>
      same(host.hostId, written) ||
      same(host.environmentId, written) ||
      same(host.selector, written) ||
      same(host.client?.onClient, written)
  )
  return exact.length > 0 ? exact : directory.hosts.filter((host) => same(host.label, written))
}

export function chatRouteOf(host: ChatDirectoryHost): ChatRoute {
  if (host.client) {
    return { kind: 'client', onClient: host.client.onClient, connected: host.client.connected }
  }
  return host.hostId === 'local'
    ? { kind: 'local' }
    : {
        kind: 'paired',
        on: host.selector ?? host.environmentId ?? host.hostId.replace(/^runtime:/, ''),
        environmentId: host.environmentId ?? null
      }
}

/** The host part of a chat's address as written from here: none for this host. */
export function chatHostSelector(host: ChatDirectoryHost): string | null {
  const route = chatRouteOf(host)
  return route.kind === 'local' ? null : route.kind === 'client' ? route.onClient : route.on
}

export function chatDisplayName(chat: OpenChatRow): string {
  return chat.userName ?? chat.title ?? chat.address
}

function candidateOf(host: ChatDirectoryHost, chat: OpenChatRow): ChatCandidate {
  const where = host.hostId === 'local' ? `${host.label} (this host)` : host.label
  return {
    address: formatChatAddress(chat.address, chatHostSelector(host)),
    name: chatDisplayName(chat),
    detail: [chat.workspace || null, where, openChatKindLabel(chat.kind, chat.agent)]
      .filter(Boolean)
      .join(' \u00B7 ')
  }
}

function resolved(
  host: ChatDirectoryHost,
  chat: OpenChatRow,
  matchedBy: 'name' | 'title' | 'address'
): ChatResolution {
  return {
    ok: true,
    host,
    chat,
    matchedBy,
    route: chatRouteOf(host),
    address: formatChatAddress(chat.address, chatHostSelector(host))
  }
}

function unreachableNote(hosts: readonly ChatDirectoryHost[]): string {
  const away = hosts.filter((host) => host.unreachable).map((host) => host.label)
  const notes = [
    ...(away.length > 0 ? [`${away.join(', ')} did not answer just now`] : []),
    ...hosts.flatMap((host) => (host.client ? clientNote(host.label, host.client) : []))
  ]
  return notes.length > 0 ? ` (${notes.join('; ')})` : ''
}

/** Why a paired computer's chats can't be listed from here, if they can't. */
export function clientNote(
  label: string,
  client: NonNullable<ChatDirectoryHost['client']>
): string[] {
  if (!client.capable) {
    return [`${label} runs an older Orca that can't take mail for its chats`]
  }
  if (!client.allowed) {
    return [
      `${label} doesn't let this host's chats message its chats; a person there allows it with Cmd+J "Let chats on <this host> message chats here"`
    ]
  }
  return []
}

function hostsNote(directory: ChatDirectory): string {
  const reachable = directory.hosts.map((host) =>
    host.hostId === 'local' ? `${host.label} (this host)` : host.label
  )
  return reachable.join(', ')
}

type Scope = { ok: true; hosts: ChatDirectoryHost[] } | Extract<ChatResolution, { ok: false }>

function scopeOf(directory: ChatDirectory, host: string | undefined): Scope {
  if (host === undefined) {
    return { ok: true, hosts: directory.hosts }
  }
  const hosts = matchChatHosts(directory, host)
  if (hosts.length === 0) {
    return {
      ok: false,
      code: 'host_unknown',
      message: `${host} is not reachable from here: this host reaches ${hostsNote(directory)}. Only servers this host has paired, and computers that pull from it and allow its chats, can be sent to. Nothing was sent.`
    }
  }
  if (hosts.length > 1) {
    return {
      ok: false,
      code: 'host_ambiguous',
      message: `${host} names ${hosts.length} paired servers; write one by its id: ${hosts.map((entry) => entry.environmentId ?? entry.hostId).join(', ')}. Nothing was sent.`
    }
  }
  return { ok: true, hosts }
}

function pick(
  matches: { host: ChatDirectoryHost; chat: OpenChatRow }[],
  matchedBy: 'name' | 'title',
  written: string
): ChatResolution {
  if (matches.length === 1) {
    return resolved(matches[0]!.host, matches[0]!.chat, matchedBy)
  }
  return {
    ok: false,
    code: 'ambiguous',
    message: `${matches.length} chats are ${matchedBy === 'name' ? 'named' : 'titled'} "${written}"; none was picked. Send again with --to set to one of these addresses. Nothing was sent.`,
    candidates: matches.map(({ host, chat }) => candidateOf(host, chat))
  }
}

/** The one chat `address` names in `directory`. A name matches the name the user gave a chat,
 *  exactly and in any case; only when no chat carries it is the Orca title tried. More than one
 *  match never picks one: it answers the candidates. */
export function resolveChatAddress(directory: ChatDirectory, address: ChatAddress): ChatResolution {
  // `a@b` where `b` is no host here may still be a name with an `@` in it.
  if (address.kind === 'name' && address.host !== undefined) {
    const scoped = scopeOf(directory, address.host)
    if (!scoped.ok && scoped.code === 'host_unknown') {
      const whole = resolveChatAddress(directory, {
        kind: 'name',
        name: address.written,
        written: address.written
      })
      if (whole.ok || whole.code === 'ambiguous') {
        return whole
      }
    }
  }
  const scope = scopeOf(directory, address.host)
  if (!scope.ok) {
    return scope
  }
  const { hosts } = scope
  const rows = hosts.flatMap((host) => host.chats.map((chat) => ({ host, chat })))
  if (address.kind === 'target') {
    const found = rows.filter(({ chat }) => chat.address === address.target)
    if (found.length === 1) {
      return resolved(found[0]!.host, found[0]!.chat, 'address')
    }
    if (found.length > 1) {
      return pick(found, 'name', address.target)
    }
    if (hosts.length === 1 && hosts[0]!.unreachable) {
      return {
        ok: false,
        code: 'host_unreachable',
        message: `${hosts[0]!.label} did not answer just now, so ${address.target} could not be checked. Nothing was sent.`
      }
    }
    return {
      ok: false,
      code: 'not_found',
      message: `No open chat or agent terminal ${address.target} on ${hosts.map((host) => host.label).join(', ')}${unreachableNote(hosts)}. Nothing was sent.`
    }
  }
  const named = rows.filter(({ chat }) => same(chat.userName, address.name))
  if (named.length > 0) {
    return pick(named, 'name', address.name)
  }
  const titled = rows.filter(({ chat }) => same(chat.title, address.name))
  if (titled.length > 0) {
    return pick(titled, 'title', address.name)
  }
  return {
    ok: false,
    code: 'not_found',
    message: `No open chat is named "${address.name}" on ${hosts.map((host) => host.label).join(', ')}${unreachableNote(hosts)}. Names come from /rename or an Orca rename; \`orca chat list\` shows them. Nothing was sent.`
  }
}
