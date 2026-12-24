import { useEffect, useMemo, useState } from 'react'
import { Bookmark, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { targetBotLinkItem } from '@/lib/agent-session/open/bot-link-item-target'
import { searchMessageBookmarks } from './message-bookmark-list'
import { openMessageBookmarks } from './message-bookmarks-open'
import {
  useChatMessageBookmarks,
  useMessageBookmarkScope,
  type MessageBookmarkScopeValue
} from './message-bookmark-scope'
import { MessageBookmarkRow } from './MessageBookmarkRow'
import { MessageBookmarkSearch } from './MessageBookmarkSearch'

/** A search earns its row once the list is longer than a glance. */
const SEARCH_FROM = 8

/** The chat's bookmarks, at the top of the message rail's column. Absent until it has one. */
export function ChatMessageBookmarks(): React.JSX.Element | null {
  const t = useTranslate()
  const scope = useMessageBookmarkScope()
  const { bookmarks, missing } = useChatMessageBookmarks(scope)
  const [open, setOpen] = useState(false)
  if (!scope || bookmarks.length === 0) {
    return null
  }
  const label = t('messageBookmarks.inChat', 'Bookmarks in this chat ({{count}})', {
    count: bookmarks.length
  })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* Below the pane header's icons, which paint over the transcript. In a narrow pane the button
          can cross message text, so it carries the pane's fill. */}
      <div className="absolute top-[calc(var(--orca-pane-title-height)+8px)] right-2.5 z-10 rounded-md bg-chat-pane">
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            data-chat-message-bookmarks=""
            aria-label={label}
            title={label}
          >
            <Bookmark />
          </Button>
        </PopoverTrigger>
      </div>
      <PopoverContent
        align="start"
        side="left"
        tone="panel"
        wheelScroll
        aria-label={label}
        className="flex max-h-[min(28rem,var(--radix-popover-content-available-height))] w-80 flex-col max-w-[calc(100vw-1rem)]"
      >
        <ChatBookmarkList
          scope={scope}
          bookmarks={bookmarks}
          missing={missing}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  )
}

function ChatBookmarkList({
  scope,
  bookmarks,
  missing,
  onClose
}: ReturnType<typeof useChatMessageBookmarks> & {
  scope: MessageBookmarkScopeValue
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { feed, sessionId } = scope
  const [query, setQuery] = useState('')
  const unnamed = t('messageBookmarks.unnamed', 'Message')
  const rows = useMemo(
    () => searchMessageBookmarks(bookmarks, query, unnamed),
    [bookmarks, query, unnamed]
  )
  useEffect(() => {
    // Without the check a gone message still says so when it is opened.
    void feed.check(sessionId).catch(() => undefined)
  }, [feed, sessionId])
  return (
    <>
      {bookmarks.length >= SEARCH_FROM || query ? (
        <MessageBookmarkSearch query={query} onQuery={setQuery} autoFocus />
      ) : null}
      <ul className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border overflow-y-auto">
        {rows.map((row) => (
          <MessageBookmarkRow
            key={row.bookmark.id}
            row={row}
            feed={feed}
            unavailable={missing.has(row.bookmark.id)}
            onOpen={() => {
              onClose()
              targetBotLinkItem(sessionId, row.bookmark.itemId)
            }}
          />
        ))}
        {rows.length === 0 ? (
          <li className="px-3 py-4 text-center text-xs text-muted-foreground">
            {t('messageBookmarks.noMatches', 'No bookmarks match')}
          </li>
        ) : null}
      </ul>
      <div className="shrink-0 border-t border-border p-1">
        <Button
          type="button"
          variant="ghost"
          size="menu"
          className="w-full justify-start"
          onClick={() => {
            onClose()
            openMessageBookmarks()
          }}
        >
          {t('messageBookmarks.all', 'All bookmarks')}
          <ChevronRight className="ml-auto text-muted-foreground" />
        </Button>
      </div>
    </>
  )
}
