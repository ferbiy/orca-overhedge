// overhedge: the user bubble of a prompt typed in a Remote Control client (see
// claude-remote-control-user-turn.ts). Written before its turn opens, like an Orca send's bubble,
// which the turn then anchors to.
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import type { StructuredAgentSessionEventSink } from '../../../native-chat/agent-session-wire/journal-ingress/structured-agent-session-event-sink'
import { claudeMessageBody, type ClaudeMessageEnvelope } from './claude-structured-item-translation'

export function journalRemoteControlUserBubble(
  /** Whether the prompt came from a Remote Control client. */
  isRemote: boolean,
  sink: Pick<StructuredAgentSessionEventSink, 'appendItem'>,
  identity: Parameters<StructuredAgentSessionEventSink['appendItem']>[0],
  envelope: ClaudeMessageEnvelope,
  observedAt: number
): boolean {
  const body = isRemote && envelope.role === 'user' ? claudeMessageBody(envelope) : null
  if (!body) {
    return false
  }
  sink.appendItem(identity, body, {
    turnScope: AGENT_JOURNAL_THREAD_SCOPE,
    observedAt,
    lifecycle: true
  })
  return true
}
