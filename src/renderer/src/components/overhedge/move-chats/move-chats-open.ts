// Overhedge: how anything opens the Move dialog. Call `openOverhedgeMoveChatsDialog(request)`, or
// dispatch the window event `overhedge:open-move-chats` with the request as `detail` (for code
// that must not import this module, such as another fork feature's menu).
import { useSyncExternalStore } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export const OPEN_MOVE_CHATS_EVENT = 'overhedge:open-move-chats'

export type OverhedgeMoveChatsRequest = {
  /** The host whose chats move (the workspace's host). */
  target: RuntimeClientTarget
  /** List every Claude chat in these workspaces (worktree ids on that host). */
  workspaceIds?: readonly string[]
  /** List and tick exactly these chats. */
  chatIds?: readonly string[]
  /** List and tick these coordinators with all their workers ("Coordinator and workers" on). */
  withWorkersOf?: readonly string[]
}

let current: { request: OverhedgeMoveChatsRequest; nonce: number } | null = null
let nonce = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function openOverhedgeMoveChatsDialog(request: OverhedgeMoveChatsRequest): void {
  nonce += 1
  current = { request, nonce }
  emit()
}

export function closeOverhedgeMoveChatsDialog(): void {
  current = null
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The open request (a new object per open, so a reopen resets the dialog), or null. */
export function useOverhedgeMoveChatsRequest(): {
  request: OverhedgeMoveChatsRequest
  nonce: number
} | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  )
}

function isTarget(value: unknown): value is RuntimeClientTarget {
  if (value === null || typeof value !== 'object' || !('kind' in value)) {
    return false
  }
  return (
    value.kind === 'local' ||
    (value.kind === 'environment' &&
      'environmentId' in value &&
      typeof value.environmentId === 'string')
  )
}

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : undefined
}

/** Reads a window event's `detail` into a request; null when it names no host. */
export function moveChatsRequestFromEvent(detail: unknown): OverhedgeMoveChatsRequest | null {
  if (detail === null || typeof detail !== 'object' || !('target' in detail)) {
    return null
  }
  if (!isTarget(detail.target)) {
    return null
  }
  const workspaceIds = 'workspaceIds' in detail ? stringList(detail.workspaceIds) : undefined
  const chatIds = 'chatIds' in detail ? stringList(detail.chatIds) : undefined
  const withWorkersOf = 'withWorkersOf' in detail ? stringList(detail.withWorkersOf) : undefined
  return {
    target: detail.target,
    ...(workspaceIds ? { workspaceIds } : {}),
    ...(chatIds ? { chatIds } : {}),
    ...(withWorkersOf ? { withWorkersOf } : {})
  }
}
