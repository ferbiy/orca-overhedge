import { useState } from 'react'
import { Pencil, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import {
  removeMessageBookmark,
  renameMessageBookmark
} from '@/lib/message-bookmarks/message-bookmark-actions'
import type { MessageBookmarkFeed } from '@/lib/message-bookmarks/message-bookmark-feed'
import { cn } from '@/lib/class-names'
import { MESSAGE_BOOKMARK_LIMITS } from '../../../../shared/message-bookmarks/message-bookmark-contract'
import type { MessageBookmarkRowData } from './message-bookmark-list'

/** One bookmark in either list: opens its message, renames in place, removes. */
export function MessageBookmarkRow({
  row,
  feed,
  unavailable,
  onOpen
}: {
  row: MessageBookmarkRowData
  feed: MessageBookmarkFeed
  /** Its message or chat is gone: it can only be removed. */
  unavailable: boolean
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [draft, setDraft] = useState<string | null>(null)
  const { bookmark, title, mark } = row
  const rename = t('messageBookmarks.rename', 'Rename bookmark')
  const remove = t('messageBookmarks.remove', 'Remove bookmark')
  const finish = (save: boolean): void => {
    if (save && draft !== null) {
      void renameMessageBookmark(feed, bookmark, draft)
    }
    setDraft(null)
  }
  if (draft !== null) {
    return (
      <li className="flex h-10 items-center px-1.5 [[data-message-bookmarks-sheet]_&]:px-2.5">
        <Input
          autoFocus
          density="compact"
          value={draft}
          maxLength={MESSAGE_BOOKMARK_LIMITS.label}
          aria-label={t('messageBookmarks.name', 'Bookmark name')}
          placeholder={bookmark.preview}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return
            }
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              finish(event.key === 'Enter')
            }
          }}
        />
      </li>
    )
  }
  const detail = unavailable
    ? t('messageBookmarks.unavailable', 'No longer available')
    : bookmark.label
      ? bookmark.preview
      : ''
  return (
    <li
      data-message-bookmark-row={bookmark.id}
      className="group/bookmark relative flex items-center hover:bg-accent has-[:focus-visible]:bg-accent"
    >
      <button
        type="button"
        disabled={unavailable}
        onClick={onOpen}
        className="flex min-w-0 flex-1 flex-col px-3 py-2.5 text-left [[data-message-bookmarks-sheet]_&]:px-4 after:pointer-events-none after:absolute after:inset-1 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
      >
        <span className="flex w-full min-w-0 items-baseline gap-2">
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-sm',
              unavailable ? 'text-muted-foreground' : 'text-foreground'
            )}
          >
            {mark ? (
              <>
                {title.slice(0, mark.start)}
                <mark className="bg-transparent p-0 font-semibold text-theme-accent">
                  {title.slice(mark.start, mark.end)}
                </mark>
                {title.slice(mark.end)}
              </>
            ) : (
              title
            )}
          </span>
          <span className="shrink-0 text-2xs text-muted-foreground tabular-nums can-hover:group-hover/bookmark:invisible can-hover:group-has-[:focus-visible]/bookmark:invisible">
            {formatUiShortTimeAgo(bookmark.createdAt, locale)}
          </span>
        </span>
        {detail ? (
          <span className="w-full truncate text-xs text-muted-foreground">{detail}</span>
        ) : null}
      </button>
      <span
        className={cn(
          'flex shrink-0 items-center gap-0.5 pr-1.5 [[data-message-bookmarks-sheet]_&]:pr-2.5',
          'can-hover:absolute can-hover:top-2 can-hover:right-0 can-hover:opacity-0 can-hover:group-hover/bookmark:opacity-100 can-hover:group-has-[:focus-visible]/bookmark:opacity-100'
        )}
      >
        {unavailable ? null : (
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={rename}
            title={rename}
            onClick={() => setDraft(bookmark.label ?? '')}
          >
            <Pencil />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          aria-label={remove}
          title={remove}
          onClick={() => void removeMessageBookmark(feed, bookmark)}
        >
          <X />
        </Button>
      </span>
    </li>
  )
}
