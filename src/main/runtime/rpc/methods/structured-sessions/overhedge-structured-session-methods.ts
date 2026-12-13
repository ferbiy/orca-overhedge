// Overhedge: the fork's structured-session methods, one spread in structured-agent-session.ts (at its
// line cap): the chat header's Remote Control button and the Claude Code panels' /status read.
import { STRUCTURED_AGENT_SESSION_REMOTE_CONTROL_METHODS } from '../../../../native-chat/agent-session-wire/orca-commands/structured-agent-session-remote-control-rpc'
import { CLAUDE_CHAT_STATUS_METHODS } from '../../../../chat-routing/claude-chat-status-rpc'

export const OVERHEDGE_STRUCTURED_SESSION_METHODS = [
  ...STRUCTURED_AGENT_SESSION_REMOTE_CONTROL_METHODS,
  ...CLAUDE_CHAT_STATUS_METHODS
]
