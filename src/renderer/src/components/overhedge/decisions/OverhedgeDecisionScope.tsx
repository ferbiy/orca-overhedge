// Overhedge: wraps an assistant message's text so its `[!DECISION]` blocks draw as answerable cards.
// Without this scope (a user message, agent mail, a subagent's sheet, a chat with no composer draft)
// the blocks stay plain quotes.
import { useContext, useMemo, type ComponentProps, type ReactNode } from 'react'
import { NativeChatPacedMarkdown } from '../../native-chat/markdown/NativeChatPacedMarkdown'
import { useNativeChatVisualOwner } from '@/lib/agent-session/tab-identity/native-chat-visual-owner'
import { NativeChatInSubagentSheet } from '../../native-chat/subagents/native-chat-subagent-sheet-context'
import { structuredAgentSessionDraftScopeKey } from '@/store/native-chat/drafts/native-chat-draft-scope'
import { parseDecisions } from '../../../../../shared/overhedge-decisions/decision-grammar'
import { DecisionMessageScopeContext, type DecisionMessageScope } from './decision-message-context'

export function OverhedgeDecisionScope({
  messageId,
  content,
  enabled,
  children
}: {
  messageId: string
  content: string
  enabled: boolean
  children: ReactNode
}): React.JSX.Element {
  const owner = useNativeChatVisualOwner()
  const inSheet = useContext(NativeChatInSubagentSheet)
  const sessionId = enabled && !inSheet ? (owner?.sessionId ?? null) : null
  const decisions = useMemo(() => (sessionId ? parseDecisions(content) : []), [content, sessionId])
  const scope = useMemo<DecisionMessageScope | null>(
    () =>
      sessionId && decisions.length > 0
        ? { messageId, decisions, draftScopeKey: structuredAgentSessionDraftScopeKey(sessionId) }
        : null,
    [decisions, messageId, sessionId]
  )
  // Always the provider, so the text below never remounts when its first decision streams in.
  return (
    <DecisionMessageScopeContext.Provider value={scope}>
      {children}
    </DecisionMessageScopeContext.Provider>
  )
}

/** The assistant row's paced markdown inside its decision scope (the row's one-line slot). */
export function OverhedgeDecisionPacedMarkdown({
  decisions,
  ...props
}: ComponentProps<typeof NativeChatPacedMarkdown> & {
  /** The row is the agent's own reply, whose decisions the person answers. */
  decisions: boolean
}): React.JSX.Element {
  return (
    <OverhedgeDecisionScope messageId={props.rowKey} content={props.content} enabled={decisions}>
      <NativeChatPacedMarkdown {...props} />
    </OverhedgeDecisionScope>
  )
}
