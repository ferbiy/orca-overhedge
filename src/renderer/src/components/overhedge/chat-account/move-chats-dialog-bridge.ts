// Overhedge: the optional hand-over to the "Move chats to account" dialog, which another fork
// feature provides. A menu shows its "Move chats to another account…" link only while a dialog is
// registered, so without that feature the link is absent and nothing breaks.
import { useSyncExternalStore } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export type MoveChatsDialogRequest = {
  /** The host whose chats move. */
  target: RuntimeClientTarget
  /** Chats to tick first. */
  chatIds: string[]
}

type Opener = (request: MoveChatsDialogRequest) => void

let opener: Opener | null = null
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

/** The Move dialog calls this once when it mounts; returns the unregister. */
export function registerMoveChatsDialog(open: Opener): () => void {
  opener = open
  emit()
  return () => {
    if (opener === open) {
      opener = null
      emit()
    }
  }
}

/** False (and a no-op) when no Move dialog is registered. */
export function openMoveChatsDialog(request: MoveChatsDialogRequest): boolean {
  if (!opener) {
    return false
  }
  opener(request)
  return true
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useMoveChatsDialogAvailable(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => opener !== null,
    () => false
  )
}
