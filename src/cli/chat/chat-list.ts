// Overhedge: `orca chat list`, the chat directory as a person or an agent reads it. See
// OVERHEDGE.md, "Send to any chat by name".
import { formatChatAddress } from '../../shared/chat-routing/chat-address'
import {
  openChatKindLabel,
  type ChatDirectory
} from '../../shared/chat-routing/chat-directory-contracts'
import { chatHostSelector, chatRouteOf, clientNote } from '../../shared/chat-routing/chat-route'

export type ChatListView = {
  hosts: {
    hostId: string
    label: string
    thisHost: boolean
    /** `--on` from here; absent for this host. */
    on?: string
    /** A paired computer that pulls from here: `--on-client` and whether it is connected now. */
    client?: { onClient: string; connected: boolean; note?: string }
    unreachable?: true
    legacy?: true
    chats: {
      /** The name its user gave it; null when it has only an Orca title. */
      name: string | null
      title: string | null
      /** What `orca chat send --to` takes to reach exactly this one. */
      address: string
      target: string
      kind: 'chat' | 'terminal'
      agent: string | null
      workspace: string
      state: string
      updatedAt: number
    }[]
  }[]
}

export function chatListView(directory: ChatDirectory): ChatListView {
  return {
    hosts: directory.hosts.map((host) => {
      const route = chatRouteOf(host)
      const selector = chatHostSelector(host)
      return {
        hostId: host.hostId,
        label: host.label,
        thisHost: route.kind === 'local',
        ...(route.kind === 'paired' ? { on: route.on } : {}),
        ...(route.kind === 'client' && host.client
          ? {
              client: {
                onClient: route.onClient,
                connected: route.connected,
                ...(clientNote(host.label, host.client)[0]
                  ? { note: clientNote(host.label, host.client)[0] }
                  : {})
              }
            }
          : {}),
        ...(host.unreachable ? { unreachable: true as const } : {}),
        ...(host.legacy ? { legacy: true as const } : {}),
        chats: [...host.chats]
          .sort(
            (a, b) =>
              Number(b.userName !== undefined) - Number(a.userName !== undefined) ||
              b.updatedAt - a.updatedAt
          )
          .map((chat) => ({
            name: chat.userName ?? null,
            title: chat.title,
            address: formatChatAddress(chat.address, selector),
            target: chat.address,
            kind: chat.kind,
            agent: chat.agent,
            workspace: chat.workspace,
            state: chat.state,
            updatedAt: chat.updatedAt
          }))
      }
    })
  }
}

export function formatChatList(view: ChatListView): string {
  const blocks = view.hosts.map((host) => {
    const heading = host.thisHost
      ? `${host.label} (this host)`
      : host.client
        ? `${host.label} (paired computer, ${host.client.connected ? 'connected' : 'not connected: delivered when it connects, within 24 h'}, --on-client ${host.client.onClient})`
        : `${host.label} (paired server, --on ${host.on})`
    if (host.unreachable) {
      return `${heading}\n  did not answer just now`
    }
    if (host.client?.note) {
      return `${heading}\n  ${host.client.note}`
    }
    const note = host.legacy ? '\n  runs an older Orca: chats only, no names' : ''
    if (host.chats.length === 0) {
      return `${heading}${note}\n  no open chats`
    }
    const rows = host.chats.map((chat) => {
      const name = chat.name ?? `(untitled) ${chat.title ?? ''}`.trim()
      const detail = [chat.workspace, openChatKindLabel(chat.kind, chat.agent), chat.state]
        .filter(Boolean)
        .join(' \u00B7 ')
      return `  ${name} \u2014 ${detail}\n    ${chat.address}`
    })
    return `${heading}${note}\n${rows.join('\n')}`
  })
  return [
    ...blocks,
    '',
    'Send with: orca chat send --to "<name>" --body "<message>" (or --to one of the addresses above).'
  ].join('\n')
}
