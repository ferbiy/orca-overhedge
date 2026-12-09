// Overhedge: the composer's way to open a Claude Code panel for its chat (`/status`). False when the
// chat cannot have one (no host yet, or its host's Orca answered `method_not_found` before); the
// composer then sends the command, and the chat's host answers it as text. `/help` needs no host
// call: it lists the catalog the composer already has.
import { claudePanelTarget, openOverhedgeClaudePanel } from './claude-panels-open'
import { claudeStatusPanelSupported } from './claude-status-client'
import { claudePanelReadSupported } from './claude-panel-read'
import { isNotInChatRow } from '../../../../../shared/chat-routing/claude-chat-commands'
import { openClaudeMemoryFile } from './claude-memory-open'
import { OVERHEDGE_CLAUDE_MEMORY_METHOD } from '../../../../../shared/rpc-contract/overhedge-claude-memory-params'
import { OVERHEDGE_CLAUDE_HOOKS_METHOD } from '../../../../../shared/rpc-contract/overhedge-claude-hooks-params'
import { OVERHEDGE_CLAUDE_FOLDERS_METHOD } from '../../../../../shared/rpc-contract/overhedge-claude-folders-params'
import { OVERHEDGE_CLAUDE_EXPORT_METHOD } from '../../../../../shared/rpc-contract/overhedge-claude-export-params'
import type { AgentSessionSlashCommand } from '../../../../../shared/agent-session/agent-session-wire'

type PanelTransport = {
  sessionId: string
  worktreeId?: string
  runtime: 'local' | 'remote'
  runtimeEnvironmentId: string | null
  mcpPanel?: { open: () => void }
  sessionCommands?: readonly AgentSessionSlashCommand[]
}

export type OverhedgeClaudePanelOpen = (
  panel: string,
  extras?: { insert?: (text: string) => void; argument?: string }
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
    // Drift guard: the session's own command of this name (not Orca's row) runs as itself.
    const owned = transport.sessionCommands?.some(
      (row) => row.name === panel && !isNotInChatRow(row)
    )
    if (!target || owned) {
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
    if (panel === 'memory' || panel === 'hooks') {
      const method =
        panel === 'memory' ? OVERHEDGE_CLAUDE_MEMORY_METHOD : OVERHEDGE_CLAUDE_HOOKS_METHOD
      if (!claudePanelReadSupported(method, target)) {
        return false
      }
      const openFile = memoryFileOpener(transport)
      openOverhedgeClaudePanel({
        panel,
        sessionId: transport.sessionId,
        target,
        ...(openFile ? { openFile } : {})
      })
      return true
    }
    if (panel === 'add-dir' || panel === 'export') {
      const method =
        panel === 'add-dir' ? OVERHEDGE_CLAUDE_FOLDERS_METHOD : OVERHEDGE_CLAUDE_EXPORT_METHOD
      if (!claudePanelReadSupported(method, target)) {
        return false
      }
      // `/export`: the saved file opens in Orca's editor.
      const openFile = panel === 'export' ? memoryFileOpener(transport) : undefined
      openOverhedgeClaudePanel({
        panel,
        sessionId: transport.sessionId,
        target,
        ...(extras.argument ? { argument: extras.argument } : {}),
        ...(openFile ? { openFile } : {})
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

/** Opens a memory file in Orca's editor, on the chat's host; absent where the chat has no workspace. */
function memoryFileOpener(
  transport: PanelTransport
): ((path: string, cwd: string | undefined) => void) | undefined {
  const { worktreeId } = transport
  if (!worktreeId) {
    return undefined
  }
  return (path, cwd) =>
    openClaudeMemoryFile(path, {
      worktreeId,
      worktreePath: cwd ?? '',
      runtimeEnvironmentId: transport.runtime === 'remote' ? transport.runtimeEnvironmentId : null
    })
}
