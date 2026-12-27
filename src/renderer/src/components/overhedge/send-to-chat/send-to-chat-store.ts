// Overhedge: who opened "Send to chat…", and whether this Orca offers it. See OVERHEDGE.md,
// "Send to chat".
import { useEffect, useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { useAppStore } from '@/store'
import { ownWorkspaceValues } from '@/lib/workspace/ownership/own-workspace-entries'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { resolveCmdJActiveGroupId } from '@/components/cmd-j/quick-action-context'
import { resolveActiveNativeChatSplitTarget } from '@/components/native-chat/pane/routing/native-chat-layout-actions'
import type { AppState } from '@/store/types'
import { probeSendToChat, type SendToChatCall } from './send-to-chat-send'
import type { SendToChatSender } from './send-to-chat-view-model'

export type SendToChatOpen = {
  sender: SendToChatSender | null
  /** A recipient to start on (a crew row's agent): its mail address. */
  preselectAddress?: string
}

let opened: SendToChatOpen | null = null
// null: not asked yet; the controls stay hidden until this Orca says it has the method.
let available: boolean | null = null
let probing: Promise<void> | null = null
// What the person typed survives closing the dialog until it is sent.
let draft = ''
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const localSendToChatCall: SendToChatCall = (method, params) =>
  callRuntimeRpc<unknown>({ kind: 'local' }, method, params)

export function keptSendToChatDraft(): string {
  return draft
}

export function keepSendToChatDraft(text: string): void {
  draft = text
}

export function openSendToChat(open: SendToChatOpen): void {
  opened = open
  emit()
}

export function closeSendToChat(): void {
  opened = null
  emit()
}

export function useSendToChatOpen(): SendToChatOpen | null {
  return useSyncExternalStore(subscribe, () => opened)
}

/** Asks this Orca once whether it offers Send to chat to this window. */
export function ensureSendToChatProbed(call: SendToChatCall = localSendToChatCall): void {
  if (available !== null || probing) {
    return
  }
  probing = probeSendToChat(call).then((ok) => {
    available = ok
    probing = null
    emit()
  })
}

export function isSendToChatAvailable(): boolean {
  ensureSendToChatProbed()
  return available === true
}

/** True once this Orca has the method; every control hides otherwise (`method_not_found`). */
export function useSendToChatAvailable(): boolean {
  useEffect(() => ensureSendToChatProbed(), [])
  return useSyncExternalStore(subscribe, () => available === true)
}

/** The structured chat `sessionId` as a sender: its host resolved like its pane (null for this
 *  computer, undefined when it can't be told). */
export function sendToChatSenderFor(state: AppState, sessionId: string): SendToChatSender {
  // Own workspaces only: a viewed teammate workspace's chat never sends as this person's.
  const tab = ownWorkspaceValues(state.unifiedTabsByWorktree)
    .flat()
    .find((entry) => entry.contentType === 'agent-session' && entry.entityId === sessionId)
  const target = tab
    ? structuredAgentSessionTargetForHost(structuredAgentSessionOwnerForTab(state, tab))
    : null
  return {
    sessionId,
    environmentId: target ? (target.kind === 'local' ? null : target.environmentId) : undefined
  }
}

/** The chat shown in the active group, when it is a structured chat. */
export function activeSendToChatSender(state: AppState): SendToChatSender | null {
  const worktreeId = state.activeWorktreeId
  const groupId = resolveCmdJActiveGroupId(state, worktreeId)
  const target = resolveActiveNativeChatSplitTarget(state, worktreeId, groupId)
  if (!worktreeId || target?.kind !== 'workspace-tab') {
    return null
  }
  const tab = state.unifiedTabsByWorktree[worktreeId]?.find(
    (entry) => entry.id === target.unifiedTabId
  )
  return tab ? sendToChatSenderFor(state, tab.entityId) : null
}

export function openSendToChatFromActiveChat(preselectAddress?: string): void {
  openSendToChat({
    sender: activeSendToChatSender(useAppStore.getState()),
    ...(preselectAddress ? { preselectAddress } : {})
  })
}

/** Test seam. */
export function resetSendToChatStoreForTests(value: boolean | null = null): void {
  opened = null
  available = value
  probing = null
  emit()
}
