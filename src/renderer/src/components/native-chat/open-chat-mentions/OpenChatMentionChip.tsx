// Overhedge: an open chat mentioned in the person's own message, drawn as a chip: a chat icon and
// the name the user gave the chat. Its tooltip says what and where the chat is; clicking opens the
// chat when this window can reach its open tab. See OVERHEDGE.md, "Open-chat mention chips".
import { MessageSquare, SquareTerminal } from 'lucide-react'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { ownerInputs as TAB_OWNER_FIELDS } from '@/components/native-chat/session/status/structured-agent-session-tab-owner-cache'
import { useTranslate } from '@/i18n/use-translate'
import { isMac } from '@/app-shell/chrome/app-window-chrome'
import { cn } from '@/lib/class-names'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { activateStructuredAgentSessionTab } from '@/lib/agent-session/structured-agent-session-tab-activation'
import {
  executionHostIdForStructuredTarget,
  structuredAgentSessionOwnerForTab
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  openChatMentionFacts,
  readOpenChatMentionMark,
  type OpenChatMention
} from './open-chat-mention-text'
import {
  findOpenChatMentionTab,
  openChatMentionHost,
  openChatMentionSessionId,
  type OpenChatMentionBlock
} from './open-chat-mention-target'

// Its own tint and hairline: the bubble's surface is the accent colour in light themes.
const CHIP =
  'mx-px inline-flex max-w-full items-baseline gap-1 rounded-sm bg-foreground/[0.07] px-1 align-baseline font-medium ring-1 ring-inset ring-foreground/10'

/** The open tab of the mentioned chat as `worktreeId\0tabId`, or null; a string keeps the store
 *  selector stable. */
function useOpenTab(sessionId: string | null, target: RuntimeClientTarget | null): string | null {
  return useAppStoreFields(TAB_OWNER_FIELDS, (state) => {
    if (!sessionId || !target) {
      return null
    }
    const owner = executionHostIdForStructuredTarget(target)
    const tab = findOpenChatMentionTab(
      state.unifiedTabsByWorktree,
      sessionId,
      (candidate) => structuredAgentSessionOwnerForTab(state, candidate) === owner
    )
    return tab ? `${tab.worktreeId}\u0000${tab.id}` : null
  })
}

export function OpenChatMentionChip({ mark }: { mark: string }): React.JSX.Element | null {
  const facts = readOpenChatMentionMark(mark)
  if (!facts) {
    return null
  }
  const sender: RuntimeClientTarget | null =
    facts.sender === null
      ? null
      : facts.sender === 'local'
        ? { kind: 'local' }
        : { kind: 'environment', environmentId: facts.sender }
  return <MentionChip mention={facts.mention} sender={sender} />
}

function MentionChip({
  mention,
  sender
}: {
  mention: OpenChatMention
  sender: RuntimeClientTarget | null | undefined
}): React.JSX.Element {
  const t = useTranslate()
  const environments = useAppStoreKey('runtimeEnvironments')
  const localLabel = isMac
    ? t('overhedge.chatMentions.thisMac', 'this Mac')
    : t('overhedge.chatMentions.thisComputer', 'this computer')
  const host = openChatMentionHost(mention, sender, environments, localLabel)
  const sessionId = openChatMentionSessionId(mention)
  const openTab = useOpenTab(sessionId, host.target)
  const block: OpenChatMentionBlock | null = mention.terminal
    ? 'terminal'
    : !host.target
      ? 'not-paired'
      : !openTab
        ? 'not-open'
        : null
  const reason =
    block === 'terminal'
      ? t('overhedge.chatMentions.chipTerminal', 'Open agent terminals from the sidebar')
      : block === 'not-paired'
        ? t('overhedge.chatMentions.chipNotPaired', "{{value0}} isn't paired with this computer", {
            value0: host.label
          })
        : block === 'not-open'
          ? t('overhedge.chatMentions.chipNotOpen', 'Not open on {{value0}} now', {
              value0: host.label
            })
          : null
  const facts = openChatMentionFacts(mention, host.label)
  const Icon = mention.terminal ? SquareTerminal : MessageSquare
  const content = (
    <>
      <Icon aria-hidden className="size-3 shrink-0 self-center text-muted-foreground" />
      <span className="min-w-0 max-w-64 truncate">{mention.label}</span>
    </>
  )
  const open = (): void => {
    if (!openTab || !host.target) {
      return
    }
    const [worktreeId, tabId] = openTab.split('\u0000')
    activateAndRevealWorkspace(worktreeId)
    activateStructuredAgentSessionTab({ worktreeId, tabId, target: host.target })
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {block ? (
          <span
            tabIndex={0}
            data-overhedge-open-chat-chip="blocked"
            aria-label={`${mention.label}, ${facts}. ${reason}`}
            className={cn(
              CHIP,
              'cursor-default outline-none focus-visible:ring-1 focus-visible:ring-ring'
            )}
          >
            {content}
          </span>
        ) : (
          <button
            type="button"
            data-overhedge-open-chat-chip="link"
            aria-label={`${mention.label}, ${facts}`}
            onClick={open}
            className={cn(
              CHIP,
              'cursor-pointer border-0 text-foreground outline-none hover:bg-foreground/[0.12] focus-visible:ring-ring'
            )}
          >
            {content}
          </button>
        )}
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-72">
        <div className="font-medium">{mention.label}</div>
        <div>{facts}</div>
        <div className="opacity-80">
          {reason ?? t('overhedge.chatMentions.chipOpen', 'Click to open this chat')}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
