// Overhedge: Claude Code commands the desktop chat runs as Orca's own feature. `/branch` forks the
// chat like `/fork`; `/rewind` (`/checkpoint`, `/undo`) opens "Rewind to here" on the latest
// message that offers it, whose own confirmation follows. When neither can run here (no fork, no
// pane found), the draft is sent and the server answers it with a pointer instead
// (src/main/chat-routing/claude-chat-command-guard.ts), which is also what the phone gets.
import { useCallback, useMemo, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { translate } from '@/i18n/i18n'
import type { AgentType } from '../../../../../shared/agent-status/contracts/agent-status-types'
import {
  latestRewindAction,
  overhedgeClaudeChatAlias
} from '../../../../../shared/chat-routing/claude-chat-commands'
import {
  writeNativeChatComposerText,
  type NativeChatComposerInput
} from '@/components/native-chat/composer/editor/native-chat-composer-input'

function focusedChatPane(): Element | null {
  return typeof document === 'undefined'
    ? null
    : (document.activeElement?.closest('[data-native-chat-root]') ?? null)
}

export function useOverhedgeClaudeChatAliases(args: {
  agent: AgentType
  structured: boolean
  /** Runs Orca's `/fork` for this draft; false when this chat cannot fork. */
  runFork: (draft: string) => boolean
  forkAvailable: boolean
  editor: {
    textareaRef: RefObject<NativeChatComposerInput | null>
    setDraft: (value: string) => void
    setCaret: Dispatch<SetStateAction<number>>
    setActiveSuggestion: Dispatch<SetStateAction<number>>
  }
  setNotice: (notice: string | null) => void
  /** Opens Orca's panel for a command (`/status`, `/help`); false where it cannot, so the draft
   *  is sent. `insert` lets a panel put a command in this composer. */
  openPanel?: (
    panel: string,
    extras?: { insert?: (text: string) => void; argument?: string }
  ) => boolean
}): { matchesDraft: (draft: string) => boolean; consume: (draft: string) => boolean } {
  const { agent, structured, runFork, forkAvailable, setNotice, openPanel } = args
  const { textareaRef, setDraft, setCaret, setActiveSuggestion } = args.editor

  const clearDraft = useCallback(() => {
    setDraft('')
    setCaret(0)
    setActiveSuggestion(0)
    const input = textareaRef.current
    if (input) {
      writeNativeChatComposerText(input, '', 0)
    }
  }, [setActiveSuggestion, setCaret, setDraft, textareaRef])

  const aliasOf = useCallback(
    (draft: string) => {
      if (!structured || agent !== 'claude') {
        return null
      }
      const alias = overhedgeClaudeChatAlias(draft)
      if (alias?.kind === 'panel') {
        return openPanel ? alias : null
      }
      return alias && alias.kind !== 'rewind' && !forkAvailable ? null : alias
    },
    [agent, forkAvailable, openPanel, structured]
  )

  const consume = useCallback(
    (draft: string): boolean => {
      const alias = aliasOf(draft)
      if (alias?.kind === 'fork') {
        return runFork('/fork')
      }
      if (alias?.kind === 'fork-with-text') {
        setNotice(
          translate(
            'overhedge.slashCommands.branchTakesNoName',
            "Send /branch on its own: Orca's fork has no name. Rename the new chat afterwards."
          )
        )
        return true
      }
      if (alias?.kind === 'panel') {
        const insert = (text: string): void => {
          setDraft(text)
          setCaret(text.length)
          setActiveSuggestion(0)
          const input = textareaRef.current
          if (input) {
            writeNativeChatComposerText(input, text, text.length)
          }
        }
        if (
          !openPanel?.(alias.panel, {
            insert,
            ...(alias.argument ? { argument: alias.argument } : {})
          })
        ) {
          return false
        }
        clearDraft()
        setNotice(null)
        return true
      }
      if (alias?.kind !== 'rewind') {
        return false
      }
      const pane = focusedChatPane()
      if (!pane) {
        return false
      }
      const action = latestRewindAction({
        querySelectorAll: (selector) => pane.querySelectorAll<HTMLElement>(selector)
      })
      if (!action) {
        setNotice(
          translate(
            'overhedge.slashCommands.rewindNothing',
            'There is no message to rewind to yet.'
          )
        )
        return true
      }
      if (action.getAttribute('aria-disabled') === 'true') {
        setNotice(action.getAttribute('aria-description'))
        return true
      }
      clearDraft()
      setNotice(null)
      action.click()
      return true
    },
    [
      aliasOf,
      clearDraft,
      openPanel,
      runFork,
      setActiveSuggestion,
      setCaret,
      setDraft,
      setNotice,
      textareaRef
    ]
  )

  const matchesDraft = useCallback((draft: string) => aliasOf(draft) !== null, [aliasOf])
  return useMemo(() => ({ consume, matchesDraft }), [consume, matchesDraft])
}
