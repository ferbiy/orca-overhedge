// Overhedge: calls `agentSession.claudeStatus` on the chat's own host and remembers hosts whose
// Orca predates it, so `/status` goes to that host as text there (its server answers it, or Claude
// says it isn't available) instead of opening a panel that cannot load.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  OVERHEDGE_CLAUDE_STATUS_METHOD,
  type OverhedgeClaudeStatus
} from '../../../../../shared/rpc-contract/overhedge-claude-status-params'
import { isMethodNotFound } from '../remote-control/remote-control-view-model'
import { remoteControlHostKey } from '../remote-control/remote-control-client'

const STATUS_CALL_TIMEOUT_MS = 15_000

export type ClaudeStatusView =
  | { kind: 'loading' }
  | { kind: 'answer'; status: OverhedgeClaudeStatus }
  | { kind: 'unsupported' }
  | { kind: 'unreachable'; error: string }

const unsupportedHosts = new Set<string>()

/** False once the chat's host answered `method_not_found`. */
export function claudeStatusPanelSupported(target: RuntimeClientTarget): boolean {
  return !unsupportedHosts.has(remoteControlHostKey(target))
}

export function resetClaudeStatusClientForTests(): void {
  unsupportedHosts.clear()
}

/** One read; never throws. */
export async function callClaudeStatus(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<ClaudeStatusView> {
  try {
    const status = await callRuntimeRpc<OverhedgeClaudeStatus>(
      target,
      OVERHEDGE_CLAUDE_STATUS_METHOD,
      { sessionId },
      { timeoutMs: STATUS_CALL_TIMEOUT_MS }
    )
    return { kind: 'answer', status }
  } catch (error) {
    if (isMethodNotFound(error)) {
      unsupportedHosts.add(remoteControlHostKey(target))
      return { kind: 'unsupported' }
    }
    return { kind: 'unreachable', error: error instanceof Error ? error.message : String(error) }
  }
}
