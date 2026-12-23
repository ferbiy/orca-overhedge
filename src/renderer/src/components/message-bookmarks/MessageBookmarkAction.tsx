import { useState } from 'react'
import { Bookmark } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  addMessageBookmark,
  removeMessageBookmark,
  renameMessageBookmark
} from '@/lib/message-bookmarks/message-bookmark-actions'
import type { MessageBookmarkFeed } from '@/lib/message-bookmarks/message-bookmark-feed'
import {
  MESSAGE_BOOKMARK_LIMITS,
  type MessageBookmark
} from '../../../../shared/message-bookmarks/message-bookmark-contract'
import { useMessageBookmark } from './message-bookmark-scope'

/** Bookmark in a message's action row: a click bookmarks it at once, then offers a name. */
export function MessageBookmarkAction({
  itemId,
  className
}: {
  itemId: string
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const scope = useMessageBookmark(itemId)
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  if (!scope) {
    return null
  }
  const { bookmark, feed, sessionId } = scope
  const label = bookmark
    ? t('messageBookmarks.edit', 'Edit bookmark')
    : t('messageBookmarks.add', 'Bookmark message')
  const add = async (): Promise<void> => {
    setAdding(true)
    const added = await addMessageBookmark(feed, sessionId, itemId)
    setAdding(false)
    setOpen(added !== null)
  }
  return (
    <Popover open={open && bookmark !== null} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-message-bookmark-action=""
          aria-label={label}
          title={label}
          aria-pressed={bookmark !== null}
          disabled={adding}
          onClick={(event) => {
            if (!bookmark) {
              // The popover opens once the bookmark it names exists.
              event.preventDefault()
              void add()
            }
          }}
          className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-md text-chat-foreground-faint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            // A subagent's transcript is its own journal, which a chat's bookmarks do not reach.
            '[[data-native-chat-subagent-view]_&]:hidden',
            className,
            bookmark && 'text-foreground'
          )}
        >
          <Bookmark className={cn('size-3.5', bookmark && 'fill-current')} />
        </button>
      </PopoverTrigger>
      {bookmark ? (
        <PopoverContent align="start" side="top" tone="panel" className="w-72">
          <BookmarkNameForm bookmark={bookmark} feed={feed} onDone={() => setOpen(false)} />
        </PopoverContent>
      ) : null}
    </Popover>
  )
}

function BookmarkNameForm({
  bookmark,
  feed,
  onDone
}: {
  bookmark: MessageBookmark
  feed: MessageBookmarkFeed
  onDone: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [name, setName] = useState(bookmark.label ?? '')
  const nameLabel = t('messageBookmarks.name', 'Bookmark name')
  return (
    <form
      className="flex flex-col gap-2 p-3"
      onSubmit={(event) => {
        event.preventDefault()
        void renameMessageBookmark(feed, bookmark, name)
        onDone()
      }}
    >
      <Input
        autoFocus
        density="compact"
        value={name}
        maxLength={MESSAGE_BOOKMARK_LIMITS.label}
        aria-label={nameLabel}
        placeholder={bookmark.preview || nameLabel}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            onDone()
            void removeMessageBookmark(feed, bookmark)
          }}
        >
          {t('messageBookmarks.remove', 'Remove bookmark')}
        </Button>
        <Button type="submit" size="xs">
          {t('messageBookmarks.save', 'Save')}
        </Button>
      </div>
    </form>
  )
}

/** The same toggle in the message's right-click menu, without the naming step. */
export function MessageBookmarkMenuItem({ itemId }: { itemId: string }): React.JSX.Element | null {
  const t = useTranslate()
  const scope = useMessageBookmark(itemId)
  if (!scope) {
    return null
  }
  const { bookmark, feed, sessionId } = scope
  return (
    <DropdownMenuItem
      onSelect={() =>
        void (bookmark
          ? removeMessageBookmark(feed, bookmark)
          : addMessageBookmark(feed, sessionId, itemId))
      }
    >
      <Bookmark className={cn(bookmark && 'fill-current')} />
      {bookmark
        ? t('messageBookmarks.remove', 'Remove bookmark')
        : t('messageBookmarks.add', 'Bookmark message')}
    </DropdownMenuItem>
  )
}

/** Shown at rest where the action row appears on hover, so a bookmarked message is always marked. */
export function MessageBookmarkMarker({
  itemId,
  className
}: {
  itemId: string
  className?: string
}): React.JSX.Element | null {
  const bookmark = useMessageBookmark(itemId)?.bookmark
  return bookmark ? (
    <span
      aria-hidden
      data-message-bookmark-marker=""
      data-native-chat-find-skip=""
      className={cn(
        'pointer-events-none absolute hidden max-w-60 items-center gap-1.5 text-2xs text-chat-foreground-faint transition-opacity select-none can-hover:flex group-hover:opacity-0 [.group:has(:focus-visible)_&]:opacity-0 [[data-native-chat-subagent-view]_&]:hidden',
        className
      )}
    >
      {/* The glyph is inset in its box; pull it back so it sits on the message's edge. */}
      <Bookmark className="-mx-0.5 size-3 shrink-0 fill-current" />
      {bookmark.label ? <span className="truncate">{bookmark.label}</span> : null}
    </span>
  ) : null
}
