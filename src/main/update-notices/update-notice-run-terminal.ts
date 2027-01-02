import type {
  UpdateNoticeChoice,
  UpdateNoticeRun
} from '#shared/update-notices/update-notice-contract'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { RunRecord } from './update-notice-run-record'

type Parts = OrcaRuntimeService['parts']

export type UpdateRunTerminals = {
  parts: {
    input: Pick<Parts['input'], 'sendTerminal'>
    launches: Pick<Parts['launches'], 'createTerminal'>
    queries: Pick<Parts['queries'], 'resolveTerminalPane'>
    tabClose: Pick<Parts['tabClose'], 'closeTerminal'>
  }
}

function pane(record: RunRecord, terminals: UpdateRunTerminals) {
  try {
    const paneKey = record.terminal?.paneKey
    return paneKey ? terminals.parts.queries.resolveTerminalPane(paneKey) : null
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

/** False when the command does not offer `input` right now. */
export async function typeRunChoice(
  record: RunRecord,
  choices: readonly UpdateNoticeChoice[] | undefined,
  input: string,
  terminals: UpdateRunTerminals
): Promise<boolean> {
  const terminal = runTerminal(record, terminals)
  if (!terminal || !choices?.some((choice) => choice.input === input)) {
    return false
  }
  const sent = await terminals.parts.input.sendTerminal(
    terminal.handle,
    { text: input, enter: true },
    { inputKind: 'driving' }
  )
  return sent.accepted
}
