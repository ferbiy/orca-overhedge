// Overhedge: server -> Mac chat delivery, the desktop's side. An item a paired server queued for a
// chat here (`orca_session_id:...` or `term_...`) is stored as that chat's own orchestration mail on
// the conversation the server opened, so the chat sees who sent it (the sending chat and its
// server) and its reply goes back the way bot replies do (`client_reply` / `peerMailReturn`).
// Admission: only from a server a person here allowed (client-chat-grant.ts); anything else, and
// a chat that is gone, is declined and its sender told. See OVERHEDGE.md, "Server -> Mac chat
// delivery".
import type { z } from 'zod'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import type { ClientAskPayload } from '#shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import { isClientChatTarget } from '#shared/chat-routing/client-chat-roster-contract'
import { peerMailSenderSnapshot } from '../runtime/orchestration/federation/peer-mail/peer-mail-sender-snapshot'
import { isClientChatServerAllowed } from './client-chat-grant'

export type ClientChatImportDeps = {
  /** Upstream's `declinePairedServerAsk`: its asker hears "Declined on <machine>". */
  decline: (ask: { conversationId: string; messageId: string; to: string; subject: string }) => void
  /** Upstream's `storePeerMailForAgent` with this item's fields; throws when the chat is gone. */
  store: () => Promise<unknown>
}

/** Whether this is mail for a chat here; if so it is stored or declined now. A store failure
 *  other than a refusal is thrown, so the pull holds the conversation and retries it. */
export async function importClientChatAsk(
  db: OrchestrationDb,
  asks: { serverKey: string },
  item: { conversationId: string; messageId: string },
  ask: Pick<z.infer<typeof ClientAskPayload>, 'to' | 'subject'>,
  deps: ClientChatImportDeps
): Promise<boolean> {
  if (!isClientChatTarget(ask.to)) {
    return false
  }
  const decline = () =>
    deps.decline({
      conversationId: item.conversationId,
      messageId: item.messageId,
      to: ask.to,
      subject: ask.subject
    })
  if (!isClientChatServerAllowed(db, asks.serverKey)) {
    decline()
    return true
  }
  try {
    await deps.store()
  } catch (error) {
    if (error instanceof OrchestrationError && error.code !== 'delivery_in_progress') {
      // Closed, unknown or a Run's worker: no chat here takes it.
      console.warn(`[overhedge] Declined chat mail ${item.messageId} for ${ask.to}:`, error.message)
      decline()
      return true
    }
    throw error
  }
  return true
}

/** The hook `importPairedServerItem` calls, with the ask's text already made one-line there. */
export async function importPairedServerChatItem(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  asks: { serverKey: string; environmentId: string; pairing: string },
  item: { conversationId: string; messageId: string },
  ask: z.infer<typeof ClientAskPayload>,
  /** Upstream's `declinePairedServerAsk`. */
  decline: (
    runtime: OrcaRuntimeService,
    db: OrchestrationDb,
    ask: Parameters<ClientChatImportDeps['decline']>[0]
  ) => void
): Promise<boolean> {
  if (!isClientChatTarget(ask.to)) {
    return false
  }
  return importClientChatAsk(db, asks, item, ask, {
    decline: (declined) => decline(runtime, db, declined),
    store: async () => {
      // Loaded on use: the relay starts at boot, and this brings in the whole worker start code.
      const { storePeerMailForAgent } =
        await import('../runtime/rpc/methods/orchestration/federation/peer-mail-agent-store')
      return storePeerMailForAgent(
        runtime,
        {
          conversationId: item.conversationId,
          messageId: item.messageId,
          senderLabel: ask.senderLabel,
          subject: ask.subject,
          type: ask.type,
          priority: ask.priority,
          threadId: ask.threadId,
          replyTo: ask.replyTo,
          to: ask.to,
          body: ask.body,
          peerFingerprint: asks.pairing,
          environmentId: asks.environmentId,
          senderSnapshot: peerMailSenderSnapshot(ask.senderLabel, ask.sender)
        },
        () => (db.peerMail.getPeerMailMessage(item.messageId) ? true : null)
      )
    }
  })
}

/** `importPairedServerItem`'s decision step: mail for a chat here is imported as chat mail, any
 *  other ask goes to upstream's `decideAsk` unchanged. */
export async function pairedServerChatOrDecide<
  A extends { serverKey: string; environmentId: string; pairing: string },
  I extends { conversationId: string; messageId: string }
>(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  asks: A,
  item: I,
  ask: z.infer<typeof ClientAskPayload>,
  decline: Parameters<typeof importPairedServerChatItem>[5],
  decideAsk: (
    runtime: OrcaRuntimeService,
    db: OrchestrationDb,
    asks: A,
    item: I,
    ask: z.infer<typeof ClientAskPayload>
  ) => void
): Promise<void> {
  // Any other ask is decided in the same tick, as upstream does, so asks queue in arrival order.
  if (!isClientChatTarget(ask.to)) {
    decideAsk(runtime, db, asks, item, ask)
    return
  }
  if (!(await importPairedServerChatItem(runtime, db, asks, item, ask, decline))) {
    decideAsk(runtime, db, asks, item, ask)
  }
}
