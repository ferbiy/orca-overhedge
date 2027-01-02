import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'

export function MessageBookmarkSearch({
  query,
  onQuery,
  autoFocus = false
}: {
  query: string
  onQuery: (query: string) => void
  autoFocus?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('messageBookmarks.search', 'Search bookmarks')
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3 [[data-message-bookmarks-sheet]_&]:px-4">
      <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <Input
        surface="embedded"
        density="compact"
        className="flex-1"
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        placeholder={label}
        aria-label={label}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && query && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.stopPropagation()
            onQuery('')
          }
        }}
      />
    </div>
  )
}
