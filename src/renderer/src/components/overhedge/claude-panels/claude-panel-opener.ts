// Overhedge: the composer's way to open a Claude Code panel for its chat (`/status`). False when the
// chat cannot have one (no host yet, or its host's Orca answered `method_not_found` before); the
// composer then sends the command, and the chat's host answers it as text. `/help` needs no host
// call: it lists the catalog the composer already has.
import { claudePanelTarget, openOverhedgeClaudePanel } from './claude-panels-open'
import { claudeStatusPanelSupported } from './claude-status-client'
import type { AgentSessionSlashCommand } from '../../../../../shared/agent-session/agent-session-wire'

type PanelTransport = {
  sessionId: string
  runtime: 'local' | 'remote'
  runtimeEnvironmentId: string | null
  mcpPanel?: { open: () => void }
  sessionCommands?: readonly AgentSessionSlashCommand[]
}

export type OverhedgeClaudePanelOpen = (
  panel: string,
  extras?: { insert?: (text: string) => void }
) => boolean

// One opener per transport object (memoized upstream), so the composer's callbacks stay stable.
const openers = new WeakMap<PanelTransport, OverhedgeClaudePanelOpen>()

export function overhedgeClaudePanelOpener(
  transport: PanelTransport | undefined
): OverhedgeClaudePanelOpen | undefined {
  if (!transport) {
    return undefined
  }
  const known = openers.get(transport)
  if (known) {
    return known
  }
  const opener: OverhedgeClaudePanelOpen = (panel, extras = {}) => {
    const target = claudePanelTarget(transport)
    if (!target) {
      return false
    }
    if (panel === 'help') {
      // Reads only what the composer already has, so it opens on any host.
      openOverhedgeClaudePanel({
        panel,
        sessionId: transport.sessionId,
        target,
        ...(transport.sessionCommands ? { commands: transport.sessionCommands } : {}),
        ...(extras.insert ? { insert: extras.insert } : {})
      })
      return true
    }
    if (panel !== 'status' || !claudeStatusPanelSupported(target)) {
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
