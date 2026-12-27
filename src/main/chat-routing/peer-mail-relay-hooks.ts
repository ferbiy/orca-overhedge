// Overhedge: the fork's steps in upstream's peer-mail pull loop (peer-mail-relay.ts), kept here so
// that upstream file stays within its 300-line cap with two call-site swaps and one import.
// See OVERHEDGE.md, "Chat send limits and hub relay" and "Server -> Mac chat delivery".
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import * as asksLoop from '../runtime/orchestration/federation/paired-server-asks/paired-server-asks-loop'
import { forwardHubRelayReply, importHubRelayAsk } from './hub-relay'
import { clientChatRosterParams, type ClientChatDesktop } from './client-chat-roster'

type PulledItem = Parameters<typeof asksLoop.importAsk>[3] &
  Parameters<typeof importHubRelayAsk>[3] &
  Parameters<typeof forwardHubRelayReply>[3]

/**
 * One pulled item, in the order the fork needs: a hub relay ask (hidden since 1.4.291: declined),
 * else upstream's paired-server ask, else a hub relay reply going on to the server that asked,
 * else upstream's own import (`importItem`). Undefined when one of the first three took it.
 */
export async function importPulled<T>(
  runtime: OrcaRuntimeService,
  loop: { db: OrchestrationDb; asks?: Parameters<typeof asksLoop.importAsk>[2] },
  environmentId: string,
  item: PulledItem,
  importItem: () => Promise<T | undefined>
): Promise<T | undefined> {
  if (
    (await importHubRelayAsk(runtime, loop.db, loop.asks, item)) ||
    (await asksLoop.importAsk(runtime, loop.db, loop.asks, item))
  ) {
    return undefined
  }
  if (forwardHubRelayReply(runtime, loop.db, environmentId, item)) {
    return undefined
  }
  return importItem()
}

/** Upstream's pull params, plus whether a person here lets this server's chats message the chats
 *  here (Server -> Mac chat delivery; hidden since 1.4.291, so always "not allowed"). */
export function pairedServerPullParams(
  runtime: Parameters<typeof asksLoop.pairedServerPullParams>[0] & ClientChatDesktop,
  db: OrchestrationDb,
  asks: Parameters<typeof asksLoop.pairedServerPullParams>[2]
): ReturnType<typeof asksLoop.pairedServerPullParams> {
  const params = asksLoop.pairedServerPullParams(runtime, db, asks)
  return params.clientAsks
    ? { clientAsks: { ...params.clientAsks, ...clientChatRosterParams(runtime, db, asks) } }
    : params
}
