// Overhedge: where an open-chat mention chip leads. See OVERHEDGE.md, "Open-chat mention chips".
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { parseOrcaSessionAddress } from '../../../../../shared/agent-session/identity/orca-session-address'
import type { OpenChatMention } from './open-chat-mention-text'
import { ownWorkspaceValues } from '@/lib/workspace/ownership/own-workspace-entries'

/** The host a mention names, as this window reaches it: null `target` when it can't. */
export type OpenChatMentionHost = { label: string; target: RuntimeClientTarget | null }

type Environment = { id: string; name: string }

/** `sender` is the transport of the chat the message was sent in (its owner); null when unknown,
 *  which reads as this computer. */
export function openChatMentionHost(
  mention: OpenChatMention,
  sender: RuntimeClientTarget | null | undefined,
  environments: readonly Environment[],
  localLabel: string
): OpenChatMentionHost {
  const labelOf = (target: RuntimeClientTarget): string =>
    target.kind === 'local'
      ? localLabel
      : (environments.find((environment) => environment.id === target.environmentId)?.name ??
        target.environmentId)
  if (mention.host.kind === 'sender') {
    const target = sender ?? { kind: 'local' as const }
    return { label: labelOf(target), target }
  }
  const { label, selector } = mention.host
  // A paired server, named as the sending host saved it; this window may know it by the same name.
  const environment =
    environments.find((candidate) => candidate.name === label) ??
    (selector
      ? environments.find((candidate) => candidate.id === selector || candidate.name === selector)
      : undefined)
  return environment
    ? { label: environment.name, target: { kind: 'environment', environmentId: environment.id } }
    : { label, target: null }
}

/** Why a chip is not a link; null when it can open its chat. */
export type OpenChatMentionBlock = 'terminal' | 'not-paired' | 'not-open'

/** The structured chat session a mention opens: its Orca session id. Null for a terminal. */
export function openChatMentionSessionId(mention: OpenChatMention): string | null {
  return mention.terminal ? null : parseOrcaSessionAddress(mention.address)
}

type TabLike = {
  id: string
  worktreeId: string
  contentType: string
  entityId: string
}

/** The open tab showing the mentioned chat on `target`'s host, found among every workspace's tabs.
 *  `ownerMatches` tells whether a tab runs on that host. */
export function findOpenChatMentionTab<T extends TabLike>(
  tabsByWorktree: Readonly<Record<string, readonly T[]>>,
  sessionId: string,
  ownerMatches: (tab: T) => boolean
): T | null {
  // This person's own workspaces only: a viewed teammate workspace's tabs are not ours to open.
  for (const tabs of ownWorkspaceValues(tabsByWorktree)) {
    for (const tab of tabs) {
      if (tab.contentType === 'agent-session' && tab.entityId === sessionId && ownerMatches(tab)) {
        return tab
      }
    }
  }
  return null
}
