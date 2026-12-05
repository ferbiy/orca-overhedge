// Overhedge: how a Claude chat opens one of Orca's panels for Claude Code's terminal-only commands
// (Option B: `/status`, later `/help`, `/memory`, ...). The composer calls `openOverhedgeClaudePanel`;
// `OverhedgeClaudePanelsHost` (mounted once in App.tsx) shows it.
import { useSyncExternalStore } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export type OverhedgeClaudePanel = 'status'

export type OverhedgeClaudePanelRequest = {
  panel: OverhedgeClaudePanel
  sessionId: string
  /** The chat's own host: this computer or a paired server. */
  target: RuntimeClientTarget
  /** Opens the chat's MCP panel, where the chat has one. */
  openMcp?: () => void
}

let current: { request: OverhedgeClaudePanelRequest; nonce: number } | null = null
let nonce = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function openOverhedgeClaudePanel(request: OverhedgeClaudePanelRequest): void {
  nonce += 1
  current = { request, nonce }
  emit()
}

export function closeOverhedgeClaudePanel(): void {
  current = null
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The open request (a new object per open, so reopening reloads the panel), or null. */
export function useOverhedgeClaudePanelRequest(): {
  request: OverhedgeClaudePanelRequest
  nonce: number
} | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  )
}

/** The chat's host as the composer knows it. */
export function claudePanelTarget(transport: {
  runtime: 'local' | 'remote'
  runtimeEnvironmentId: string | null
}): RuntimeClientTarget | null {
  if (transport.runtime === 'local') {
    return { kind: 'local' }
  }
  return transport.runtimeEnvironmentId
    ? { kind: 'environment', environmentId: transport.runtimeEnvironmentId }
    : null
}
