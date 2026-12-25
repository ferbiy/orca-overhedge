// Overhedge: how `orca chat send --to` names a chat. See OVERHEDGE.md, "Send to any chat by name".
import { ORCA_SESSION_ADDRESS_PREFIX } from '../agent-session/identity/orca-session-address-prefix'
import { isOrcaSessionId } from '../agent-session/identity/orca-session-address'

/** A PTY terminal's mail handle, as orchestration send takes it. */
export const CHAT_TERMINAL_ADDRESS = /^term_[A-Za-z0-9_-]+$/

/** What `--to` names: a chat by the name its user gave it, or one chat or terminal by its mail
 *  address. `host` is the text after the last `@`, as written (resolved against the directory). */
export type ChatAddress =
  | { kind: 'name'; name: string; host?: string; written: string }
  | { kind: 'target'; target: string; host?: string; written: string }

export type ChatAddressParse = { ok: true; address: ChatAddress } | { ok: false; message: string }

function splitHost(text: string): { head: string; host?: string } {
  const at = text.lastIndexOf('@')
  if (at <= 0 || at === text.length - 1) {
    return { head: text }
  }
  return { head: text.slice(0, at).trim(), host: text.slice(at + 1).trim() }
}

/** `<name>` | `<name>@<host>` | `orca_session_id:<id>[@<host>]` | `term_...[@<host>]`. */
export function parseChatAddress(input: string): ChatAddressParse {
  const written = input.trim()
  if (!written) {
    return {
      ok: false,
      message: '--to is empty: name a chat, `<name>@<host>` or orca_session_id:<id>.'
    }
  }
  const { head, host } = splitHost(written)
  const withHost = host ? { host } : {}
  if (head.startsWith(ORCA_SESSION_ADDRESS_PREFIX)) {
    const id = head.slice(ORCA_SESSION_ADDRESS_PREFIX.length)
    if (!isOrcaSessionId(id)) {
      return { ok: false, message: `${head} is not an Orca session address.` }
    }
    return { ok: true, address: { kind: 'target', target: head, ...withHost, written } }
  }
  if (head.startsWith('term_')) {
    if (!CHAT_TERMINAL_ADDRESS.test(head)) {
      return { ok: false, message: `${head} is not a terminal handle.` }
    }
    return { ok: true, address: { kind: 'target', target: head, ...withHost, written } }
  }
  return { ok: true, address: { kind: 'name', name: head, ...withHost, written } }
}

/** How a resolved chat is written back: `<target>` here, `<target>@<host>` elsewhere. */
export function formatChatAddress(target: string, hostSelector: string | null): string {
  return hostSelector ? `${target}@${hostSelector}` : target
}
