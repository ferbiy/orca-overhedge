import type { UpdateNoticeRun } from '../../shared/update-notices/update-notice-contract'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { RunRecord } from './update-notice-run-record'

export type UpdateRunTerminals = Pick<
  OrcaRuntimeService,
  'createTerminal' | 'closeTerminal' | 'resolveTerminalPane' | 'sendTerminal'
>

function pane(record: RunRecord, terminals: UpdateRunTerminals) {
  try {
    const paneKey = record.terminal?.paneKey
    return paneKey ? terminals.resolveTerminalPane(paneKey) : null
  } catch {
    return null
  }
}

/** Handles are minted anew after a restart; the pane keeps its key. */
export function runTerminal(
  record: RunRecord,
  terminals: UpdateRunTerminals
): UpdateNoticeRun['terminal'] {
  if (!record.terminal) {
    return null
  }
  const { handle, ptyId } = record.terminal
  const current = pane(record, terminals)
  return { handle: current?.handle ?? handle, ptyId: current?.ptyId ?? ptyId }
}

export function runTerminalConnected(record: RunRecord, terminals: UpdateRunTerminals): boolean {
  return pane(record, terminals)?.connected === true
}
