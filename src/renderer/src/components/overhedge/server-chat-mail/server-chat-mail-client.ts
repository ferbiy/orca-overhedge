// Overhedge: the "Chats on paired servers" dialog's calls to this computer's Orca. See
// OVERHEDGE.md, "Server → Mac chat delivery".
import { useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '../../../runtime/rpc/calls/runtime-rpc-call'
import {
  parseServerChatMailList,
  SERVER_CHAT_MAIL_LIST_METHOD,
  SERVER_CHAT_MAIL_SET_METHOD,
  type ServerChatMailList
} from '../../../../../shared/chat-routing/server-chat-mail-contract'
import type { RpcMethodName } from '../../../../../shared/rpc-contract/rpc-params-catalog.generated'

export type ServerChatMailCall = (method: RpcMethodName, params: unknown) => Promise<unknown>

const localCall: ServerChatMailCall = (method, params) =>
  callRuntimeRpc<unknown>({ kind: 'local' }, method, params)

/** Null when this Orca has no such method (an older build), so the controls hide. */
export async function readServerChatMail(
  call: ServerChatMailCall = localCall
): Promise<ServerChatMailList | null> {
  try {
    return parseServerChatMailList(await call(SERVER_CHAT_MAIL_LIST_METHOD, {}))
  } catch {
    return null
  }
}

export async function setServerChatMail(
  environmentId: string,
  allowed: boolean,
  call: ServerChatMailCall = localCall
): Promise<void> {
  await call(SERVER_CHAT_MAIL_SET_METHOD, { environmentId, allowed })
}

// Whether the dialog is open; a new number per opening, so each opening reads afresh.
let openNonce: number | null = null
let nonce = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function openServerChatMailDialog(): void {
  nonce += 1
  openNonce = nonce
  emit()
}

export function closeServerChatMailDialog(): void {
  openNonce = null
  emit()
}

export function useServerChatMailOpen(): number | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => openNonce,
    () => null
  )
}
