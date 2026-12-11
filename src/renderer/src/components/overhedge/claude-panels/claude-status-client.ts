// Overhedge: calls `agentSession.claudeStatus` on the chat's own host and remembers hosts whose
// Orca predates it, so `/status` goes to that host as text there (its server answers it, or Claude
// says it isn't available) instead of opening a panel that cannot load.
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  OVERHEDGE_CLAUDE_STATUS_METHOD,
  type OverhedgeClaudeStatus
} from '../../../../../shared/rpc-contract/overhedge-claude-status-params'
import {
  claudePanelReadSupported,
  readClaudePanel,
  resetClaudePanelReadsForTests
} from './claude-panel-read'

export type ClaudeStatusView =
  | { kind: 'loading' }
  | { kind: 'answer'; status: OverhedgeClaudeStatus }
  | { kind: 'unsupported' }
  | { kind: 'unreachable'; error: string }

/** False once the chat's host answered `method_not_found`. */
export function claudeStatusPanelSupported(target: RuntimeClientTarget): boolean {
  return claudePanelReadSupported(OVERHEDGE_CLAUDE_STATUS_METHOD, target)
}

export function resetClaudeStatusClientForTests(): void {
  resetClaudePanelReadsForTests()
}

/** One read; never throws. */
export async function callClaudeStatus(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<ClaudeStatusView> {
  const read = await readClaudePanel<OverhedgeClaudeStatus>(
    OVERHEDGE_CLAUDE_STATUS_METHOD,
    target,
    sessionId
  )
  return read.kind === 'answer' ? { kind: 'answer', status: read.value } : read
}
