// Overhedge: a message behind "Worked for..." has no row to jump to, so its turn opens as the jump starts.
import { useLayoutEffect, useMemo } from 'react'
import { useBotLinkItemTarget } from '@/lib/agent-session/open/bot-link-item-target'
import { useNativeChatBotAnswers } from '../../native-chat/messages/rows/native-chat-bot-answer-context'
import type { NativeChatResolvedPrompt } from '../../../../../shared/native-chat/input/questions/native-chat-resolution-receipt'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import {
  nativeChatTurnFold,
  nativeChatTurnFoldRow
} from '../../../../../shared/native-chat/transcript/folding/native-chat-turn-fold'
import type { NativeChatTurnStatus } from '../../../../../shared/native-chat/transcript/turns/native-chat-turn-status'

export function useLinkedTurnOpen({
  sessionId,
  messages,
  turnKeys,
  completedByTurn,
  receipts,
  expandedTurns: [expanded, toggle]
}: {
  sessionId: string | null
  messages: readonly NativeChatMessage[]
  turnKeys: readonly (string | undefined)[]
  completedByTurn: Readonly<Record<string, NativeChatTurnStatus>>
  receipts: ReadonlyMap<string, NativeChatResolvedPrompt>
  expandedTurns: readonly [ReadonlySet<string>, (turnKey: string) => void]
}): ReadonlySet<string> {
  const itemId = useBotLinkItemTarget((state) =>
    state.target?.sessionId === sessionId ? state.target?.itemId : undefined
  )
  const botAnswers = useNativeChatBotAnswers()
  const hiding = useMemo(() => {
    const index = itemId === undefined ? -1 : messages.findIndex(({ id }) => id === itemId)
    const turnKey = turnKeys[index]
    if (
      turnKey === undefined ||
      expanded.has(turnKey) ||
      completedByTurn[turnKey]?.workedSeconds == null
    ) {
      return undefined
    }
    const { foldedRows } = nativeChatTurnFold({
      rows: messages.map((message, row) =>
        nativeChatTurnFoldRow(message, turnKeys[row], receipts.get(message.id), botAnswers)
      ),
      settledTurnKeys: new Set([turnKey]),
      expandedTurnKeys: expanded
    })
    return foldedRows.has(index) ? turnKey : undefined
  }, [botAnswers, completedByTurn, expanded, itemId, messages, receipts, turnKeys])
  useLayoutEffect(() => {
    if (hiding !== undefined) {
      toggle(hiding)
    }
  }, [hiding, toggle])
  return useMemo(
    () => (hiding === undefined ? expanded : new Set([...expanded, hiding])),
    [expanded, hiding]
  )
}
