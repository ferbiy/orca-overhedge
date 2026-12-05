// Overhedge: the composer's way to open a Claude Code panel for its chat (`/status`). False when the
// chat cannot have one (no host yet, or its host's Orca answered `method_not_found` before); the
// composer then sends the command, and the chat's host answers it as text.
import { claudePanelTarget, openOverhedgeClaudePanel } from './claude-panels-open'
import { claudeStatusPanelSupported } from './claude-status-client'

type PanelTransport = {
  sessionId: string
  runtime: 'local' | 'remote'
  runtimeEnvironmentId: string | null
  mcpPanel?: { open: () => void }
}

// One opener per transport object (memoized upstream), so the composer's callbacks stay stable.
const openers = new WeakMap<PanelTransport, (panel: string) => boolean>()

export function overhedgeClaudePanelOpener(
  transport: PanelTransport | undefined
): ((panel: string) => boolean) | undefined {
  if (!transport) {
    return undefined
  }
  const known = openers.get(transport)
  if (known) {
    return known
  }
  const opener = (panel: string): boolean => {
    const target = claudePanelTarget(transport)
    if (panel !== 'status' || !target || !claudeStatusPanelSupported(target)) {
      return false
    }
    openOverhedgeClaudePanel({
      panel,
      sessionId: transport.sessionId,
      target,
      ...(transport.mcpPanel ? { openMcp: transport.mcpPanel.open } : {})
    })
    return true
  }
  openers.set(transport, opener)
  return opener
}
