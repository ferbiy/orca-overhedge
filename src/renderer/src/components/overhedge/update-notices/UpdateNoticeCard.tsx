// Overhedge: the one card for every update notice: this build's own and other tools'.
import type { ReactNode } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { CommentMarkdownExtension } from '../../comment-markdown/CommentMarkdown'
import { CommentMarkdownAsync } from '../../comment-markdown/comment-markdown-lazy'
import { Card } from '../../ui/card'
import { NoticeCloseButton } from '../../ui/notice-close-button'

// A release's notes can link anywhere, easily taken for the release's own page.
const NOTES_WITHOUT_LINKS: CommentMarkdownExtension = {
  remarkPlugins: [],
  extraFlowSyntaxMarkers: [],
  sanitizeAttributes: {},
  // An image would show as a link to its address.
  components: { a: ({ children }) => <>{children}</>, img: ({ alt }) => <>{alt}</> }
}

export function UpdateNoticeCard({
  ariaLabel,
  title,
  detail,
  notes,
  dismissLabel,
  onDismiss,
  onOpenRelease,
  children
}: {
  ariaLabel: string
  title: string
  detail: string | null
  notes: string
  dismissLabel: string
  /** Null while it can't be dismissed. */
  onDismiss: (() => void) | null
  onOpenRelease: ((event: React.MouseEvent) => void) | null
  children: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Card size="notice" role="complementary" aria-label={ariaLabel} className="relative">
      <div className="flex min-w-0 flex-col gap-3 p-4">
        {onDismiss ? <NoticeCloseButton label={dismissLabel} onClick={onDismiss} /> : null}
        <div className="flex flex-col gap-1 pe-6">
          <h3 className="text-sm font-semibold wrap-anywhere">{title}</h3>
          {detail ? <p className="text-xs text-muted-foreground wrap-anywhere">{detail}</p> : null}
        </div>
        {notes ? (
          <div className="max-h-48 overflow-y-auto overscroll-contain rounded-md border border-border bg-muted/30 px-3 py-2 scrollbar-sleek">
            <CommentMarkdownAsync
              content={notes}
              variant="compact"
              extension={NOTES_WITHOUT_LINKS}
              className="text-xs leading-relaxed text-foreground [&_h2]:text-xs [&_h2]:font-semibold"
              fallbackClassName="whitespace-pre-wrap text-xs"
            />
          </div>
        ) : null}
        {onOpenRelease ? (
          <button
            type="button"
            className="self-start text-xs text-muted-foreground underline hover:text-foreground"
            onClick={onOpenRelease}
          >
            {t('overhedge.selfUpdate.releasePage', 'Release page')}
          </button>
        ) : null}
        {children}
      </div>
    </Card>
  )
}
