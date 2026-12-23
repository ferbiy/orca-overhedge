// Overhedge: a finished turn hides its earlier messages behind "Worked for...", so a question asked
// before the turn's last work has no row to jump to, and the jump would read all history and give up.
// The turn of the message a jump names opens in the same render the jump starts in, and stays open.
import { useLayoutEffect, useMemo } from 'react'
import { useBotLinkItemTarget } from '@/lib/agent-session/open/bot-link-item-target'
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
  expandedTurns: [expanded, toggle]
}: {
  sessionId: string | null
  messages: readonly NativeChatMessage[]
  turnKeys: readonly (string | undefined)[]
  completedByTurn: Readonly<Record<string, NativeChatTurnStatus>>
  expandedTurns: readonly [ReadonlySet<string>, (turnKey: string) => void]
}): ReadonlySet<string> {
  const itemId = useBotLinkItemTarget((state) =>
    state.target?.sessionId === sessionId ? state.target?.itemId : undefined
  )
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
        nativeChatTurnFoldRow(message, turnKeys[row], undefined)
      ),
      settledTurnKeys: new Set([turnKey]),
      expandedTurnKeys: expanded
    })
    return foldedRows.has(index) ? turnKey : undefined
  }, [completedByTurn, expanded, itemId, messages, turnKeys])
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
