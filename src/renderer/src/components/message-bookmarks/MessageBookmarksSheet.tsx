import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { useTranslate } from '@/i18n/use-translate'
import { translate } from '@/i18n/i18n'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import {
  consumeBotLinkItem,
  targetBotLinkItem,
  useBotLinkItemTarget
} from '@/lib/agent-session/open/bot-link-item-target'
import {
  messageBookmarkFeed,
  type MessageBookmarkFeed,
  type MessageBookmarkFeedState
} from '@/lib/message-bookmarks/message-bookmark-feed'
import { resolveWorkspaceKeyLabel } from '@/runtime/window-ownership/window-ownership-toast-labels'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { toRuntimeExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import type { MessageBookmark } from '../../../../shared/message-bookmarks/message-bookmark-contract'
import {
  groupMessageBookmarks,
  type MessageBookmarkGroup,
  type MessageBookmarkHostList
} from './message-bookmark-list'
import { closeMessageBookmarks, useMessageBookmarksOpen } from './message-bookmarks-open'
import { MessageBookmarkRow } from './MessageBookmarkRow'
import { MessageBookmarkSearch } from './MessageBookmarkSearch'

type BookmarkHost = { key: string; name: string; feed: MessageBookmarkFeed }

function useBookmarkHosts(): BookmarkHost[] {
  const t = useTranslate()
  const environments = useAppStoreKey('runtimeEnvironments')
  return useMemo(
    () => [
      // In a browser "local" is the paired server, which the environments already list.
      ...(isPairedWebClientWindow() && environments.length > 0
        ? []
        : [
            {
              key: 'local',
              name: t('messageBookmarks.thisComputer', 'This computer'),
              feed: messageBookmarkFeed({ kind: 'local' as const })
            }
          ]),
      ...environments.map(({ id, name }) => ({
        key: `environment:${id}`,
        name: name || id,
        feed: messageBookmarkFeed({ kind: 'environment', environmentId: id })
      }))
    ],
    [environments, t]
  )
}

function useFeedStates(hosts: readonly BookmarkHost[]): readonly MessageBookmarkFeedState[] {
  const last = useRef<readonly MessageBookmarkFeedState[]>([])
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = hosts.map(({ feed }) => feed.subscribe(listener))
      return () => {
        for (const stop of stops) {
          stop()
        }
      }
    },
    [hosts]
  )
  return useSyncExternalStore(subscribe, () => {
    const next = hosts.map(({ feed }) => feed.read())
    if (
      next.length !== last.current.length ||
      next.some((state, index) => state !== last.current[index])
    ) {
      last.current = next
    }
    return last.current
  })
}

async function openBookmark(group: MessageBookmarkGroup, bookmark: MessageBookmark): Promise<void> {
  if (!group.chat) {
    toast.error(
      translate('messageBookmarks.hostUnreachable', "Couldn't reach {{host}}", {
        host: group.host.name
      })
    )
    return
  }
  closeMessageBookmarks()
  targetBotLinkItem(group.sessionId, bookmark.itemId)
  const { target } = useBotLinkItemTarget.getState()
  const opened = await activateAiVaultStructuredSession(
    {
      structuredSession: { workspaceId: group.chat.workspaceId, sessionId: group.sessionId },
      agent: group.chat.agent
    },
    undefined,
    group.host.feed.target
  )
  if (!opened && target) {
    // Otherwise the next, unrelated open of this chat would jump.
    consumeBotLinkItem(target)
  }
}

/** Every bookmark on this computer and its paired servers, by chat. Mount once. */
export function MessageBookmarksSheetHost(): React.JSX.Element | null {
  const open = useMessageBookmarksOpen((state) => state.open)
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : closeMessageBookmarks())}>
      {open ? <MessageBookmarksSheetContent /> : null}
    </Sheet>
  )
}

function MessageBookmarksSheetContent(): React.JSX.Element {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const hosts = useBookmarkHosts()
  const states = useFeedStates(hosts)
  useEffect(() => {
    for (const { feed } of hosts) {
      // An unreachable host already shows as such; a gone message still says so when opened.
      void feed.check().catch(() => undefined)
    }
  }, [hosts])
  const unnamed = t('messageBookmarks.unnamed', 'Message')
  const lists = useMemo(
    () =>
      hosts.map(({ key, name, feed }, index): MessageBookmarkHostList => ({
        key,
        name,
        feed,
        bookmarks: states[index]?.bookmarks ?? [],
        chats: states[index]?.chats ?? null,
        missing: states[index]?.missing ?? new Set()
      })),
    [hosts, states]
  )
  const groups = useMemo(
    () => groupMessageBookmarks(lists, query, unnamed),
    [lists, query, unnamed]
  )
  const offline = hosts.filter((_, index) => states[index]?.status === 'offline')
  const newer = hosts.filter((_, index) => states[index]?.newerVersion)
  const newerText =
    newer.length > 0
      ? t(
          'messageBookmarks.newerVersion',
          'Bookmarks on {{host}} were saved by a newer Orca. Update Orca there to use them.',
          { host: newer.map(({ name }) => name).join(', ') }
        )
      : null
  const empty = lists.every((list) => list.bookmarks.length === 0)
  const loading = empty && states.some((state) => state.status === 'loading')
  return (
    <SheetContent className="w-full sm:max-w-md" data-message-bookmarks-sheet="">
      <SheetHeader>
        <SheetTitle>{t('messageBookmarks.title', 'Message bookmarks')}</SheetTitle>
        <SheetDescription className="sr-only">
          {t(
            'messageBookmarks.description',
            'Messages you bookmarked, by chat. Open one to go to it.'
          )}
        </SheetDescription>
      </SheetHeader>
      {empty ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          {loading
            ? t('messageBookmarks.loading', 'Loading bookmarks…')
            : (newerText ??
              t(
                'messageBookmarks.empty',
                'No bookmarks yet. Use the bookmark button under a message to keep it here.'
              ))}
        </p>
      ) : (
        <>
          <MessageBookmarkSearch query={query} onQuery={setQuery} autoFocus />
          <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto pt-3 pb-6">
            {groups.map((group) => (
              <BookmarkGroup key={group.key} group={group} showHost={hosts.length > 1} />
            ))}
            {groups.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {t('messageBookmarks.noMatches', 'No bookmarks match')}
              </p>
            ) : null}
          </div>
        </>
      )}
      {newerText && !empty ? (
        <p className="shrink-0 border-t border-border px-4 py-2 text-xs text-muted-foreground">
          {newerText}
        </p>
      ) : null}
      {offline.length > 0 ? (
        <p className="shrink-0 border-t border-border px-4 py-2 text-xs text-muted-foreground">
          {t('messageBookmarks.hostUnreachable', "Couldn't reach {{host}}", {
            host: offline.map(({ name }) => name).join(', ')
          })}
        </p>
      ) : null}
    </SheetContent>
  )
}

function BookmarkGroup({
  group,
  showHost
}: {
  group: MessageBookmarkGroup
  showHost: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { chat, host, rows } = group
  const { target } = host.feed
  const workspace = chat
    ? resolveWorkspaceKeyLabel(
        chat.workspaceId,
        target.kind === 'environment' ? toRuntimeExecutionHostId(target.environmentId) : undefined
      )
    : null
  const place = [
    workspace === chat?.workspaceId ? null : workspace,
    showHost ? host.name : null
  ].filter(Boolean)
  const title =
    chat === null
      ? t('messageBookmarks.chatGone', 'Chat no longer available')
      : (chat?.title ?? t('messageBookmarks.untitledChat', 'Untitled chat'))
  return (
    <section aria-label={title} className="mb-6 last:mb-0">
      <h3 className="flex min-w-0 items-center gap-2 px-4 pb-1.5 text-xs text-muted-foreground">
        {isTuiAgent(chat?.agent) ? <AgentIcon agent={chat.agent} size={12} /> : null}
        <span className="truncate font-medium">{title}</span>
        {place.length > 0 ? (
          <span className="ml-auto max-w-1/2 shrink-0 truncate text-2xs">{place.join(' · ')}</span>
        ) : null}
      </h3>
      <ul className="divide-y divide-border border-y border-border">
        {rows.map((row) => (
          <MessageBookmarkRow
            key={row.bookmark.id}
            row={row}
            feed={host.feed}
            unavailable={chat === null || host.missing.has(row.bookmark.id)}
            onOpen={() => void openBookmark(group, row.bookmark)}
          />
        ))}
      </ul>
    </section>
  )
}
