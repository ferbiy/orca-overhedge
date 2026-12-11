// Overhedge: which chat an external inbox route binds. Only this host's open native chats; only a
// user-given name (exactly, any case) or an `orca_session_id:` address; never a title, never a
// terminal, never a guess among several. See OVERHEDGE.md, "External inbox".
import type { OpenChatRow } from '../../../shared/chat-mentions/open-chat-contracts'
import { parseOrcaSessionAddress } from '../../../shared/agent-session/identity/orca-session-address'
import { EXTERNAL_INBOX_ADAPTERS } from '../../../shared/chat-routing/external-inbox-contract'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-host'
import {
  conversationRecordReader,
  resolveLineageRunningSession
} from '../../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import type { RouteBinding } from './external-inbox-routes'

export type RouteResolution =
  | { ok: true; binding: RouteBinding }
  | {
      ok: false
      code: string
      message: string
      candidates?: { address: string; workspace: string }[]
    }

const fail = (
  code: string,
  message: string,
  extra: Partial<RouteResolution> = {}
): RouteResolution =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a refusal object with ok: false and a code is a RouteResolution failure.
  ({ ok: false, code, message: `${message} No route was changed.`, ...extra }) as RouteResolution

function same(a: string | undefined | null, b: string): boolean {
  return typeof a === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase()
}

export async function resolveRouteChat(input: {
  written: string
  rows: readonly OpenChatRow[]
  host: StructuredAgentSessionHost | null
  hostLabel: string
}): Promise<RouteResolution> {
  const written = input.written.trim()
  const byAddress = parseOrcaSessionAddress(written)
  const matches = byAddress
    ? input.rows.filter((row) => row.address === written)
    : input.rows.filter((row) => same(row.userName, written))
  if (matches.length === 0) {
    return fail(
      'chat_not_found',
      byAddress
        ? `No open chat ${written} on this host.`
        : `No open chat on this host is named "${written}". Names come from /rename or an Orca rename; titles are never used. \`orca chat list --host local\` shows them.`
    )
  }
  if (matches.length > 1) {
    return fail(
      'chat_ambiguous',
      `${matches.length} chats are named "${written}"; none was picked. Use one of these addresses.`,
      {
        candidates: matches.map((row) => ({ address: row.address, workspace: row.workspace }))
      }
    )
  }
  const chat = matches[0]!
  if (chat.kind !== 'chat') {
    return fail(
      'terminal_unsupported',
      `"${written}" is an agent terminal; the external inbox reaches native chats only.`
    )
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: widening a readonly tuple to string[] only to test membership.
  if (!chat.agent || !(EXTERNAL_INBOX_ADAPTERS as readonly string[]).includes(chat.agent)) {
    return fail(
      'agent_unsupported',
      `"${written}" is a ${chat.agent ?? 'unknown'} chat; the external inbox supports ${EXTERNAL_INBOX_ADAPTERS.join(' and ')} chats.`
    )
  }
  const orcaSessionId = parseOrcaSessionAddress(chat.address)
  if (!orcaSessionId || !input.host) {
    return fail(
      'chat_unavailable',
      `The native chat host is not ready, so "${written}" cannot be checked.`
    )
  }
  const store = input.host.deps.store
  const running = resolveLineageRunningSession(conversationRecordReader(store), orcaSessionId)
  if (running.kind === 'other-host') {
    return fail(
      'unsupported_host',
      `"${written}" runs on another host; a route reaches chats on this host only (phase 1).`
    )
  }
  if (running.kind === 'unverifiable') {
    return fail('chat_unavailable', `Orca cannot verify "${written}"'s current conversation.`)
  }
  if (running.sessionId.startsWith('bot-group-')) {
    return fail('agent_unsupported', `"${written}" belongs to a bot group.`)
  }
  const provider = store.getRecord(running.sessionId)?.provider
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: widening a readonly tuple to string[] only to test membership.
  if (!provider || !(EXTERNAL_INBOX_ADAPTERS as readonly string[]).includes(provider)) {
    return fail('agent_unsupported', `"${written}" runs ${provider ?? 'an unknown agent'} now.`)
  }
  let epoch: string
  try {
    epoch = (await (await input.host.journalReads(running.sessionId)).cursor()).epoch
  } catch {
    return fail('chat_unavailable', `"${written}"'s journal could not be read.`)
  }
  return {
    ok: true,
    binding: {
      chatLabel: chat.userName ?? written,
      orcaSessionId,
      sessionId: running.sessionId,
      epoch,
      agent: provider,
      workspace: chat.workspace || null,
      hostLabel: input.hostLabel
    }
  }
}
