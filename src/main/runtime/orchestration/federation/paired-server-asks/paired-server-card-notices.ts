import type { RuntimeBotsPart } from '../../../agent-session/runtime-bots-part'
// overhedge: Server -> Mac chat delivery's step in paired-server-ask-import.ts, re-exported here
// because that upstream file is at its 300-line cap since 1.4.309 (OVERHEDGE.md).
export { pairedServerChatOrDecide as chatOrDecide } from '../../../../chat-routing/client-chat-import'

/** A server's prompt came, went or moved: the agents' Needs you, Home and sidebar rows re-read.
 *  No ids: every agent's. */
export function notifyPairedServerCardsChanged(
  runtime: { parts: { bots: Pick<RuntimeBotsPart, 'notifyBotsChanged'> } },
  botIds?: readonly string[]
): void {
  runtime.parts.bots.notifyBotsChanged({ kinds: ['chats', 'bot'], ...(botIds ? { botIds } : {}) })
}
