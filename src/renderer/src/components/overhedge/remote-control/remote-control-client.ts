// Overhedge: calls `agentSession.remoteControl` on the chat's own host (this computer or a paired
// server) and remembers hosts whose Orca predates it, so every Remote Control control hides there.
import { useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  OVERHEDGE_REMOTE_CONTROL_METHOD,
  type OverhedgeRemoteControlAction,
  type OverhedgeRemoteControlAnswer
} from '../../../../../shared/rpc-contract/overhedge-remote-control-params'
import { isMethodNotFound, type RemoteControlView } from './remote-control-view-model'
import { errorMessage } from '../../../../../shared/errors/error-message'

/** Enabling waits on Claude's bridge registration only on the host; the call itself answers at once. */
const REMOTE_CONTROL_CALL_TIMEOUT_MS = 20_000

export function remoteControlHostKey(target: RuntimeClientTarget): string {
  return target.kind === 'local' ? 'local' : `environment:${target.environmentId}`
}

const unsupportedHosts = new Set<string>()
const openRequests = new Map<string, number>()
/** The newest Remote Control status row per chat, published by the chat's own transcript. */
const rowKeys = new Map<string, string | null>()
/** Header buttons mounted per chat: the `⋯` menu entry shows only where one can open. */
const mountedButtons = new Map<string, number>()
const listeners = new Set<() => void>()

function changed(): void {
  listeners.forEach((notify) => notify())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** False once the host answered `method_not_found`; true until then. */
export function useRemoteControlSupported(hostKey: string | null): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hostKey !== null && !unsupportedHosts.has(hostKey),
    () => true
  )
}

/** The `⋯` menu asks the chat's header button to open its popover. */
export function requestRemoteControlPopover(sessionId: string): void {
  openRequests.set(sessionId, (openRequests.get(sessionId) ?? 0) + 1)
  changed()
}

/** Counts open requests for a chat; a change means "open now". */
export function useRemoteControlOpenRequests(sessionId: string): number {
  return useSyncExternalStore(
    subscribe,
    () => openRequests.get(sessionId) ?? 0,
    () => 0
  )
}

/** The chat's transcript reports its newest Remote Control row; a change re-reads the state. */
export function publishRemoteControlRowKey(sessionId: string, key: string | null): void {
  if ((rowKeys.get(sessionId) ?? null) === key) {
    return
  }
  if (key === null) {
    rowKeys.delete(sessionId)
  } else {
    rowKeys.set(sessionId, key)
  }
  changed()
}

export function useRemoteControlRowKey(sessionId: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => rowKeys.get(sessionId) ?? null,
    () => null
  )
}

/** Counts a mounted header button; returns its remover. */
export function registerRemoteControlButton(sessionId: string): () => void {
  mountedButtons.set(sessionId, (mountedButtons.get(sessionId) ?? 0) + 1)
  changed()
  return () => {
    const left = (mountedButtons.get(sessionId) ?? 1) - 1
    if (left > 0) {
      mountedButtons.set(sessionId, left)
    } else {
      mountedButtons.delete(sessionId)
    }
    changed()
  }
}

export function useRemoteControlButtonMounted(sessionId: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => mountedButtons.has(sessionId),
    () => false
  )
}

export function resetRemoteControlClientForTests(): void {
  unsupportedHosts.clear()
  openRequests.clear()
  rowKeys.clear()
  mountedButtons.clear()
  changed()
}

/** One call; never throws. `status` reads in the background, so an idle host is not woken. */
export async function callRemoteControl(
  target: RuntimeClientTarget,
  params: { sessionId: string; action: OverhedgeRemoteControlAction; name?: string }
): Promise<RemoteControlView> {
  try {
    const answer = await callRuntimeRpc<OverhedgeRemoteControlAnswer>(
      target,
      OVERHEDGE_REMOTE_CONTROL_METHOD,
      params,
      {
        timeoutMs: REMOTE_CONTROL_CALL_TIMEOUT_MS,
        ...(params.action === 'status' ? { background: true } : {})
      }
    )
    return { kind: 'answer', answer }
  } catch (error) {
    if (isMethodNotFound(error)) {
      const key = remoteControlHostKey(target)
      if (!unsupportedHosts.has(key)) {
        unsupportedHosts.add(key)
        changed()
      }
      return { kind: 'unsupported' }
    }
    return { kind: 'unreachable', error: errorMessage(error) }
  }
}
