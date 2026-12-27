// Overhedge: the hub relay cards this computer holds (relays from one paired server to another that
// wait for a person), read from this computer's own Orca and re-read on its `chats` notices. See
// OVERHEDGE.md, "Chat send limits and hub relay".
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import {
  HUB_RELAY_CARDS_METHOD,
  HUB_RELAY_DECIDE_METHOD,
  parseHubRelayCardList,
  type HubRelayCard
} from '../../../../../shared/chat-routing/hub-relay-card-contract'
import { errorMessage } from '../../../../../shared/errors/error-message'

export type HubRelayDecision = 'once' | 'always' | 'deny'

const NO_CARDS: readonly HubRelayCard[] = []

let cards: readonly HubRelayCard[] = NO_CARDS
let reading: Promise<void> | null = null
let again = false
let stopNotices: (() => void) | null = null
const listeners = new Set<() => void>()

function readCards(): void {
  if (reading) {
    again = true
    return
  }
  reading = callRuntimeRpc<unknown>({ kind: 'local' }, HUB_RELAY_CARDS_METHOD, {})
    .then((answer) => {
      cards = parseHubRelayCardList(answer)?.cards ?? NO_CARDS
      listeners.forEach((listener) => listener())
    })
    .catch((error: unknown) => {
      // An Orca without the relay (older, or hidden) has no cards to show.
      if (!(error instanceof RuntimeRpcCallError && error.code === 'method_not_found')) {
        console.error('Failed to read hub relays waiting for a person:', error)
      }
    })
    .finally(() => {
      reading = null
      if (again) {
        again = false
        readCards()
      }
    })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!stopNotices) {
    stopNotices = onBotsChanged(readCards, LOCAL_EXECUTION_HOST_ID, { kinds: ['chats'] })
    readCards()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopNotices?.()
      stopNotices = null
    }
  }
}

const readSnapshot = (): readonly HubRelayCard[] => cards
const readNone = (): readonly HubRelayCard[] => NO_CARDS
const subscribeToNothing = (): (() => void) => () => {}

/** The relay cards for one chat on a paired server: the chat that asked, open here. */
export function useHubRelayCardsForChat(
  environmentId: string | null,
  rootSession: string | null
): readonly HubRelayCard[] {
  // Only a paired server's chat can have asked; a chat here never reads the list.
  const remote = environmentId !== null && rootSession !== null
  const all = useSyncExternalStore(
    remote ? subscribe : subscribeToNothing,
    remote ? readSnapshot : readNone,
    remote ? readSnapshot : readNone
  )
  if (!remote) {
    return NO_CARDS
  }
  const shown = all.filter(
    (card) => card.environmentId === environmentId && card.rootSession === rootSession
  )
  return shown.length === 0 ? NO_CARDS : shown
}

/** A person's answer, on this computer's own Orca (the hub); the list drops the card once answered. */
export async function decideHubRelay(messageId: string, decision: HubRelayDecision): Promise<void> {
  try {
    await callRuntimeRpc<unknown>({ kind: 'local' }, HUB_RELAY_DECIDE_METHOD, {
      messageId,
      decision
    })
  } catch (error) {
    toast.error(errorMessage(error))
  } finally {
    readCards()
  }
}
