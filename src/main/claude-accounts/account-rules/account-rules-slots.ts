// Overhedge: the two one-line slots upstream's limit observers call. Kept free of the engine's
// imports, so loading an observer loads nothing else; the engine fills them in at install.
// See OVERHEDGE.md, "Account rules".
import type { AgentStatusIpcPayload } from '../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { HostUsageLimitCut } from '../../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-chain'

export type AccountRulesSlotTarget = {
  noteChatLimit(id: string, cut: HostUsageLimitCut | null): void
  noteTerminalTurnEnd(paneKey: string, row: AgentStatusIpcPayload | null, remote: boolean): void
}

let target: AccountRulesSlotTarget | null = null

export function setAccountRulesSlotTarget(next: AccountRulesSlotTarget | null): void {
  target = next
}

/** The chat usage-limit sweep saw `cut` on chat `id`. */
export function overhedgeNoteChatLimit(id: string, cut: HostUsageLimitCut | null): void {
  target?.noteChatLimit(id, cut)
}

/** A terminal pane's turn ended. */
export function overhedgeNoteTerminalTurnEnd(
  turnEnd: boolean,
  paneKey: string,
  row: AgentStatusIpcPayload | null | undefined,
  remote: boolean
): void {
  if (turnEnd) {
    target?.noteTerminalTurnEnd(paneKey, row ?? null, remote)
  }
}
