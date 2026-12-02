// Overhedge: reads and writes a structured chat's composer draft for the decision cards and bar.
// The draft store is the composer's own: a mounted composer shows the change at once.
import { useCallback, useSyncExternalStore } from 'react'
import { subscribeToNativeChatComposerDraft } from '../../native-chat/drafts/native-chat-composer-draft-store'
import {
  readNativeChatDraftCache,
  writeNativeChatDraftCache
} from '../../native-chat/drafts/native-chat-draft-views'
import { nativeChatComposerScopeDestination } from '../../native-chat/composer/focus/native-chat-composer-destination'
import { withDecisionAnswer, withDecisionPrompt } from './decision-draft'

const NO_SUBSCRIPTION = (): (() => void) => () => {}

/** The draft's text, live; '' without a scope. */
export function useDecisionDraft(scopeKey: string | null): string {
  const subscribe = useCallback(
    (listener: () => void) =>
      scopeKey ? subscribeToNativeChatComposerDraft(scopeKey, listener) : NO_SUBSCRIPTION(),
    [scopeKey]
  )
  return useSyncExternalStore(subscribe, () => (scopeKey ? readNativeChatDraftCache(scopeKey) : ''))
}

/** A chip: writes or replaces the decision's answer line; nothing is sent and focus stays. */
export function answerDecisionInDraft(scopeKey: string, number: number, answer: string): void {
  writeNativeChatDraftCache(
    scopeKey,
    withDecisionAnswer(readNativeChatDraftCache(scopeKey), number, answer)
  )
}

/** "Other…": an empty `N. ` line (or the existing one), then the composer takes focus. */
export function promptDecisionInDraft(scopeKey: string, number: number): void {
  writeNativeChatDraftCache(
    scopeKey,
    withDecisionPrompt(readNativeChatDraftCache(scopeKey), number)
  )
  // After the composer has drawn the new text, so the caret lands at its end.
  requestAnimationFrame(() => {
    nativeChatComposerScopeDestination(scopeKey)?.focus({ caretAtEnd: true, glow: true })
  })
}
