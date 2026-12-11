// Overhedge: what the open-chat `@` rows took from upstream's crew mentions, which 1.4.287
// deleted with the disabled Crew UI (#53753). See OVERHEDGE.md, "Chat mentions of open chats".
import { mapAgentStatusStateToVisualStatus } from '@/lib/agent-status/aggregation/worktree-agent-status'
import type { WorktreeStatus } from '../../../../../shared/worktree/row-display/worktree-status-rollup'
import { isAgentStatusState } from '../../../../../shared/agent-status/contracts/agent-status-types'
import type { OrchestrationAgentReference } from '../../../../../shared/orchestration/mailbox/orchestration-agent-reference'
import type { NativeChatRoomMention } from '../composer/native-chat-composer-types'

/** Agent rows of the `@` menu and the mail reference each one inserts as upstream's agent pill. */
export type AgentMentions = {
  mentions: readonly NativeChatRoomMention[]
  references: ReadonlyMap<string, OrchestrationAgentReference>
}

export const NO_AGENT_MENTIONS: AgentMentions = Object.freeze({
  mentions: [],
  references: new Map()
})

/** The sidebar's status dot for a chat's recorded agent state. */
export function openChatStatus(state: string): WorktreeStatus {
  return isAgentStatusState(state) ? mapAgentStatusStateToVisualStatus(state) : 'inactive'
}

/** Agent rows for `@query`: names that start with it, then names and details that hold it. */
export function rankAgentMentions(
  members: readonly { name: string; detail?: string; key?: string }[],
  query: string
): string[] {
  const needle = query.toLocaleLowerCase()
  const has = (text: string | undefined) => text?.toLocaleLowerCase().includes(needle) === true
  const starts = members.filter((member) => member.name.toLocaleLowerCase().startsWith(needle))
  const named = members.filter((member) => !starts.includes(member) && has(member.name))
  const described = members.filter(
    (member) => !starts.includes(member) && !named.includes(member) && has(member.detail)
  )
  return [...starts, ...named, ...described].map((member) => member.key ?? member.name)
}
