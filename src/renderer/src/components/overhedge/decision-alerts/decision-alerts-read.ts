// Overhedge: one read of a chat's open decisions on its own host (this computer or a paired
// server). An older host answers method_not_found and is remembered per host (claude-panel-read).
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  OVERHEDGE_OPEN_DECISIONS_METHOD,
  type OverhedgeOpenDecisions
} from '../../../../../shared/rpc-contract/overhedge-open-decisions-params'
import { claudePanelReadSupported, readClaudePanel } from '../claude-panels/claude-panel-read'
import type { DecisionRead } from './decision-alerts-tracker'

export function openDecisionsReadSupported(target: RuntimeClientTarget): boolean {
  return claudePanelReadSupported(OVERHEDGE_OPEN_DECISIONS_METHOD, target)
}

export async function readChatOpenDecisions(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<DecisionRead> {
  const read = await readClaudePanel<OverhedgeOpenDecisions>(
    OVERHEDGE_OPEN_DECISIONS_METHOD,
    target,
    sessionId
  )
  switch (read.kind) {
    case 'answer':
      return { kind: 'answer', value: read.value }
    case 'loading':
      return { kind: 'unreachable', error: 'loading' }
    default:
      return read
  }
}
