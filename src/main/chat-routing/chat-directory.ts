// Overhedge: the chat directory, every open chat this host can send mail to: its own, and each
// paired server's as that server lists them (`agent.listOpenChats`, the same fan-out as the
// composer's "Open chats"). See OVERHEDGE.md, "Send to any chat by name".
import { hostname } from 'node:os'
import type { OpenChatRow } from '../../shared/chat-mentions/open-chat-contracts'
import {
  listPairedOpenChats,
  type OpenChatPairedServers
} from '../../shared/chat-mentions/open-chat-paired-servers'
import type {
  ChatDirectory,
  ChatDirectoryHost
} from '../../shared/chat-routing/chat-directory-contracts'

// A server that does not answer in this time is listed as out of reach; the rest still answers.
const PAIRED_READ_TIMEOUT_MS = 8_000

export type ChatDirectorySources = {
  localRows: () => Promise<OpenChatRow[]>
  paired: OpenChatPairedServers
  /** Paired computers that pull from this host and named their chats (server -> Mac mail). */
  clients?: () => ChatDirectoryHost[]
  localLabel?: string
}

/** This machine's name as people know it (`orca-ide`, not `orca-ide.local`). */
export function localHostLabel(): string {
  return hostname().replace(/\.local$/i, '') || 'this host'
}

export async function buildChatDirectory(
  sources: ChatDirectorySources,
  options: { localOnly?: boolean } = {}
): Promise<ChatDirectory> {
  const [local, paired] = await Promise.all([
    sources.localRows(),
    options.localOnly ? Promise.resolve([]) : listPairedOpenChats(sources.paired)
  ])
  const hosts: ChatDirectoryHost[] = [
    { hostId: 'local', label: sources.localLabel ?? localHostLabel(), chats: local },
    ...paired.map((listing): ChatDirectoryHost => ({
      hostId: listing.hostId,
      ...(listing.environmentId ? { environmentId: listing.environmentId } : {}),
      label: listing.label ?? listing.environmentId ?? listing.hostId,
      ...(listing.selector ? { selector: listing.selector } : {}),
      chats: listing.chats,
      ...(listing.unreachable ? { unreachable: true as const } : {}),
      ...(listing.legacy ? { legacy: true as const } : {})
    })),
    ...(options.localOnly ? [] : (sources.clients?.() ?? []))
  ]
  return { hosts }
}

/** The servers this host has saved (the ones `--on` resolves), read through the transport the
 *  desktop and headless serve both use for them. Background calls: a listing never wakes an idle
 *  server. On the desktop a server the person disconnected in Orca is left out. */
export function hostPairedServers(): OpenChatPairedServers {
  return {
    servers: async () => {
      const [{ createOrchestrationEnvironmentTransport }, disconnected] = await Promise.all([
        import('../ipc/runtime-environments/requests/orchestration-environment-transport'),
        manuallyDisconnected()
      ])
      const environments = (await createOrchestrationEnvironmentTransport().list?.()) ?? []
      return environments
        .filter((environment) => !disconnected(environment.environmentId))
        .map((environment) => ({
          environmentId: environment.environmentId,
          label: environment.name || null
        }))
    },
    call: async (environmentId, method, params) => {
      const [{ getAppEnvironment }, { callRuntimeEnvironment }] = await Promise.all([
        import('../../shared/app-lifecycle/app-environment'),
        import('../ipc/runtime-environments/requests/runtime-environment-transport-routing')
      ])
      const response = await callRuntimeEnvironment(
        getAppEnvironment().getPath('userData'),
        environmentId,
        method,
        params,
        PAIRED_READ_TIMEOUT_MS,
        undefined,
        undefined,
        { background: true }
      )
      if (response.ok === true) {
        return response.result
      }
      throw Object.assign(new Error(response.error.message), { code: response.error.code })
    }
  }
}

// The desktop keeps the person's "Disconnect" in memory; headless serve has no such switch.
async function manuallyDisconnected(): Promise<(environmentId: string) => boolean> {
  if (!process.versions.electron) {
    return () => false
  }
  const { isRuntimeEnvironmentManuallyDisconnected } =
    await import('../ipc/runtime-environments/connectivity/runtime-environment-manual-disconnect')
  return isRuntimeEnvironmentManuallyDisconnected
}
