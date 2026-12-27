// Overhedge: comments of a plugin task, asked for only when the section opens; see
// docs/reference/plugin-authoring.md "Editing a task".
import type React from 'react'
import { useState, useSyncExternalStore } from 'react'
import { ChevronRight, LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { Button } from '@/components/ui/button'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatUiRelativeTime } from '@/i18n/relative-time-format'
import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { useTranslate } from '@/i18n/use-translate'
import { useNow } from '@/lib/window-activity/use-now'
import {
  createPluginTaskCommentThread,
  type PluginTaskCommentThread,
  type PluginTaskThreadComment
} from './plugin-task-comment-thread'
import type { PluginTaskSourceTarget } from './plugin-task-source-client'

const COMMENT_MAX_CHARS = 16_000
const FULL_TIME: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

export function PluginTaskComments({
  target,
  itemId,
  canAdd
}: {
  target: PluginTaskSourceTarget
  itemId: string
  canAdd: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [thread] = useState(() =>
    createPluginTaskCommentThread({
      target,
      itemId,
      onUnseenError: (message) =>
        toast.error(
          t(
            'overhedge.taskSources.comments.unseenError',
            'Comment not sent: {{value0}}. The text is kept in the task.',
            { value0: message }
          )
        )
    })
  )
  return (
    <div className="mt-5 border-t border-border/50 pt-3">
      <Button
        variant="ghost"
        size="xs"
        className="group -ml-2"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          if (!open) {
            thread.loadLatest()
          }
        }}
      >
        <ChevronRight className="transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none" />
        {t('overhedge.taskSources.comments.title', 'Comments')}
      </Button>
      {open ? (
        <div className="space-y-3 pt-2">
          <PluginTaskCommentList thread={thread} canAdd={canAdd} />
        </div>
      ) : null}
    </div>
  )
}

function PluginTaskCommentList({
  thread,
  canAdd
}: {
  thread: PluginTaskCommentThread
  canAdd: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const now = useNow(60_000)
  const state = useSyncExternalStore(thread.subscribe, thread.getState)
  const { comments, loading, loadError } = state
  return (
    <>
      {loadError ? (
        <div className="space-y-2 text-xs">
          <p role="alert" className="text-destructive">
            {loadError}
          </p>
          {comments.length === 0 ? (
            <Button variant="outline" size="xs" onClick={thread.loadLatest}>
              {t('overhedge.taskSources.retry', 'Try again')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {state.olderCursor ? (
        <Button variant="outline" size="xs" disabled={loading !== null} onClick={thread.loadOlder}>
          {loading === 'older' ? <LoaderCircle className="animate-spin" /> : null}
          {t('overhedge.taskSources.comments.loadOlder', 'Load older')}
        </Button>
      ) : null}
      {loading === 'latest' && comments.length === 0 ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <LoaderCircle className="size-3.5 animate-spin" />
          {t('overhedge.taskSources.comments.loading', 'Loading comments…')}
        </div>
      ) : comments.length === 0 && !loadError ? (
        <p className="text-xs text-muted-foreground">
          {t('overhedge.taskSources.comments.empty', 'No comments yet.')}
        </p>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => (
            <PluginTaskCommentRow key={comment.id} comment={comment} now={now} />
          ))}
        </ul>
      )}
      {canAdd ? (
        <PluginTaskCommentBox thread={thread} draft={state.draft} error={state.sendError} />
      ) : null}
    </>
  )
}

function PluginTaskCommentRow({
  comment,
  now
}: {
  comment: PluginTaskThreadComment
  now: number
}): React.JSX.Element {
  const t = useTranslate()
  const createdAt = comment.createdAt ? Date.parse(comment.createdAt) : Number.NaN
  return (
    <li className="space-y-0.5">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">
          {comment.author ??
            (comment.sending
              ? t('overhedge.taskSources.comments.you', 'You')
              : t('overhedge.taskSources.comments.unknownAuthor', 'Unknown'))}
        </span>
        {comment.sending ? (
          <span>{t('overhedge.taskSources.comments.sending', 'Sending…')}</span>
        ) : Number.isNaN(createdAt) ? null : (
          <time dateTime={comment.createdAt} title={uiDateTimeFormat(FULL_TIME).format(createdAt)}>
            {formatUiRelativeTime(Math.min(0, createdAt - now))}
          </time>
        )}
        {comment.replyCount ? (
          <span>
            {t('overhedge.taskSources.comments.replies', 'Replies: {{value0}}', {
              value0: comment.replyCount
            })}
          </span>
        ) : null}
      </div>
      <CommentMarkdown content={comment.bodyMarkdown} variant="document" className="text-sm" />
    </li>
  )
}

function PluginTaskCommentBox({
  thread,
  draft,
  error
}: {
  thread: PluginTaskCommentThread
  draft: string
  error: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const isMac = navigator.userAgent.includes('Mac')
  const label = t('overhedge.taskSources.comments.write', 'Write a comment')
  return (
    <div className="space-y-2">
      <Textarea
        value={draft}
        onChange={(event) => thread.setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (
            !event.nativeEvent.isComposing &&
            event.key === 'Enter' &&
            (isMac ? event.metaKey : event.ctrlKey)
          ) {
            event.preventDefault()
            thread.send()
          }
        }}
        maxLength={COMMENT_MAX_CHARS}
        placeholder={label}
        aria-label={label}
        aria-invalid={error !== null}
      />
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {t('overhedge.taskSources.comments.notSent', 'Not sent: {{value0}}', { value0: error })}
        </p>
      ) : null}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="xs" disabled={draft.trim() === ''} onClick={thread.send}>
            {t('overhedge.taskSources.comments.send', 'Comment')}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          <ShortcutKeyCombo keys={[isMac ? '⌘' : 'Ctrl', 'Enter']} />
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
