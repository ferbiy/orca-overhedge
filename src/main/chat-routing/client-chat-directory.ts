// Overhedge: the chat directory's rows for paired computers (desktops) that pull from this host and
// named their chats on a pull. A connected one is reached at once; one away for less than the
// queue's lifetime is still listed, its mail waiting here until it connects. See OVERHEDGE.md,
// "Server -> Mac chat delivery".
import type { ChatDirectoryHost } from '../../shared/chat-routing/chat-directory-contracts'
import type { RuntimeKey } from '../runtime/construction/runtime-key'
import { connectedClientRosters } from '../runtime/orchestration/federation/client-asks/client-ask-listeners'
import { rememberedClientChatRosters, type ClientChatRosterEntry } from './client-chat-roster'

export function clientChatDirectoryHosts(
  owner: RuntimeKey,
  options: { now?: number; connected?: ReadonlySet<string> } = {}
): ChatDirectoryHost[] {
  const connected =
    options.connected ?? new Set(connectedClientRosters(owner).map((client) => client.onClient))
  const entries = rememberedClientChatRosters(owner, options.now)
  // Two computers sharing an installation id (a copied profile) can't be told apart by
  // `--on-client`: only the newest is listed, as only one of them would get the mail.
  const seen = new Set<string>()
  const unique: ClientChatRosterEntry[] = []
  for (const entry of entries) {
    if (!seen.has(entry.installationId)) {
      seen.add(entry.installationId)
      unique.push(entry)
    }
  }
  return unique.map((entry) => ({
    hostId: `client:${entry.installationId}`,
    label: entry.name,
    chats: entry.rows,
    client: {
      onClient: entry.installationId,
      connected: connected.has(entry.installationId),
      capable: entry.capable,
      allowed: entry.allowed
    }
  }))
}
