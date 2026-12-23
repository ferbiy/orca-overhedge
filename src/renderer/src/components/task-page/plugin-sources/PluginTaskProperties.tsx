// Overhedge: tags, people, priority and due date of a plugin task, editable where its source says
// so; see docs/reference/plugin-authoring.md "Editing a task".
import type React from 'react'
import { ChevronDown, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { PluginStatusColorDot } from '@/components/plugins/status-color/PluginStatusColorDot'
import { useTranslate } from '@/i18n/use-translate'
import type {
  PluginTaskEditSupport,
  PluginTaskFieldOption,
  PluginTaskFields
} from '../../../../../shared/plugins/tasks/plugin-task-edit-schema'
import { PluginTaskDueDate } from './PluginTaskDueDate'
import { PluginTaskOptionPicker } from './PluginTaskOptionPicker'
import { PluginTaskOverlayButton } from './PluginTaskOverlayButton'
import type { PluginTaskFieldEditor, PluginTaskFieldName } from './plugin-task-field-editor'
import { clearPluginTaskOptions } from './plugin-task-option-cache'
import type { PluginTaskSourceTarget } from './plugin-task-source-client'

export function PluginTaskProperties({
  target,
  itemId,
  fields,
  support,
  errors,
  closed,
  editor
}: {
  target: PluginTaskSourceTarget
  itemId: string
  fields: PluginTaskFields
  /** What may change; `{}` shows the values only. */
  support: PluginTaskEditSupport
  errors: Partial<Record<PluginTaskFieldName, string>>
  closed: boolean
  editor: PluginTaskFieldEditor
}): React.JSX.Element {
  const t = useTranslate()
  const { assignees, priority, due, tags } = fields
  const priorityEdit = support.priority
  const errorProps = (field: PluginTaskFieldName) => ({
    error: errors[field],
    onDismissError: () => editor.dismissError(field)
  })
  const toggle = (
    field: 'tags' | 'assignees',
    option: PluginTaskFieldOption,
    selected: boolean
  ): void => editor.edit({ field, change: selected ? 'remove' : 'add', option })

  return (
    <dl className="flex-none space-y-1 border-b border-border/50 px-4 py-2 text-xs">
      {assignees ? (
        <PropertyRow
          label={t('overhedge.taskSources.edit.assignees', 'Assignees')}
          {...errorProps('assignees')}
        >
          {assignees.map((person) => (
            <ValueChip
              key={person.value}
              option={person}
              onRemove={support.assignees && (() => toggle('assignees', person, true))}
            />
          ))}
          {support.assignees ? (
            <PluginTaskOptionPicker
              request={{ target, itemId, field: 'assignees', scope: support.assignees.scope }}
              label={t('overhedge.taskSources.edit.addAssignee', 'Add assignee')}
              searchLabel={t('overhedge.taskSources.edit.searchPeople', 'Search people')}
              selected={assignees}
              onToggle={(option, selected) => toggle('assignees', option, selected)}
            />
          ) : assignees.length === 0 ? (
            <NoValue />
          ) : null}
        </PropertyRow>
      ) : null}
      {priority !== undefined ? (
        <PropertyRow
          label={t('overhedge.taskSources.edit.priority', 'Priority')}
          {...errorProps('priority')}
        >
          {priorityEdit ? (
            <PluginTaskOverlayButton
              variant="outline"
              popup="menu"
              label={
                <>
                  <PluginStatusColorDot color={priority?.color} />
                  {priority?.label ?? t('overhedge.taskSources.edit.noPriority', 'No priority')}
                  <ChevronDown />
                </>
              }
            >
              {(trigger) => (
                <DropdownMenu defaultOpen>
                  <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {priorityEdit.options.map((option) => (
                      <DropdownMenuItem
                        key={option.value}
                        disabled={option.value === priority?.value}
                        onSelect={() => editor.edit({ field: 'priority', option })}
                      >
                        <PluginStatusColorDot color={option.color} />
                        {option.label}
                      </DropdownMenuItem>
                    ))}
                    {priorityEdit.clearable ? (
                      <DropdownMenuItem
                        disabled={priority === null}
                        onSelect={() => editor.edit({ field: 'priority', option: null })}
                      >
                        {t('overhedge.taskSources.edit.noPriority', 'No priority')}
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </PluginTaskOverlayButton>
          ) : priority ? (
            <ValueChip option={priority} />
          ) : (
            <NoValue />
          )}
        </PropertyRow>
      ) : null}
      {due !== undefined ? (
        <PropertyRow label={t('overhedge.taskSources.edit.due', 'Due date')} {...errorProps('due')}>
          <PluginTaskDueDate
            due={due}
            closed={closed}
            onChange={support.due && ((next) => editor.edit({ field: 'due', due: next }))}
          />
        </PropertyRow>
      ) : null}
      {tags ? (
        <PropertyRow label={t('overhedge.taskSources.edit.tags', 'Tags')} {...errorProps('tags')}>
          {tags.map((tag) => (
            <ValueChip
              key={tag.value}
              option={tag}
              onRemove={support.tags && (() => toggle('tags', tag, true))}
            />
          ))}
          {support.tags ? (
            <PluginTaskOptionPicker
              request={{ target, itemId, field: 'tags', scope: support.tags.scope }}
              label={t('overhedge.taskSources.edit.addTag', 'Add tag')}
              searchLabel={t('overhedge.taskSources.edit.searchTags', 'Search tags')}
              selected={tags}
              onToggle={(option, selected) => toggle('tags', option, selected)}
              onCreate={
                support.tags.create
                  ? (label) => {
                      toggle('tags', { value: label, label }, false)
                      // Why: the next picker must list the new tag too.
                      clearPluginTaskOptions(target)
                    }
                  : undefined
              }
            />
          ) : tags.length === 0 ? (
            <NoValue />
          ) : null}
        </PropertyRow>
      ) : null}
    </dl>
  )
}

function PropertyRow({
  label,
  error,
  onDismissError,
  children
}: {
  label: string
  error?: string
  onDismissError: () => void
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-2">
      <dt className="flex h-6 items-center text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-1">
        {children}
        {error ? (
          <p role="alert" className="flex w-full items-center gap-1 text-destructive">
            <span className="min-w-0 break-words">
              {t('overhedge.taskSources.edit.notSaved', 'Not saved: {{value0}}', { value0: error })}
            </span>
            <Button
              variant="ghost"
              size="chip"
              className="shrink-0"
              onClick={onDismissError}
              aria-label={t('overhedge.taskSources.edit.dismissError', 'Dismiss error')}
            >
              <X />
            </Button>
          </p>
        ) : null}
      </dd>
    </div>
  )
}

function ValueChip({
  option,
  onRemove
}: {
  option: PluginTaskFieldOption
  onRemove?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Badge variant="outline" className="h-6 max-w-full shrink">
      <PluginStatusColorDot color={option.color} />
      <span className="truncate">{option.label}</span>
      {onRemove ? (
        <Button
          variant="ghost-muted"
          size="chip"
          className="-mr-1 shrink-0"
          onClick={onRemove}
          aria-label={t('overhedge.taskSources.edit.remove', 'Remove {{value0}}', {
            value0: option.label
          })}
        >
          <X />
        </Button>
      ) : null}
    </Badge>
  )
}

function NoValue(): React.JSX.Element {
  const t = useTranslate()
  return (
    <span className="flex h-6 items-center text-muted-foreground">
      {t('overhedge.taskSources.edit.none', 'None')}
    </span>
  )
}
