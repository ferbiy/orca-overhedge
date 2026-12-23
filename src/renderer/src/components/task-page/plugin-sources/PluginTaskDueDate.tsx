// Overhedge: the due date of a plugin task and its picker; see docs/reference/plugin-authoring.md
// "Editing a task".
import type React from 'react'
import { useState } from 'react'
import { CalendarClock, CalendarDays } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MonthCalendar } from '@/components/ui/month-calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import type { PluginTaskDue } from '../../../../../shared/plugins/tasks/plugin-task-edit-schema'
import { PluginTaskOverlayButton } from './PluginTaskOverlayButton'

const THIS_YEAR: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }
const OTHER_YEAR: Intl.DateTimeFormatOptions = { ...THIS_YEAR, year: 'numeric' }
const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }

function localDay(due: PluginTaskDue): Date {
  const [year, month, day] = due.date.split('-').map(Number)
  const [hours, minutes] = (due.time ?? '00:00').split(':').map(Number)
  return new Date(year, month - 1, day, hours, minutes)
}

function calendarDate(day: Date): string {
  const pad = (value: number, length: number): string => String(value).padStart(length, '0')
  return `${pad(day.getFullYear(), 4)}-${pad(day.getMonth() + 1, 2)}-${pad(day.getDate(), 2)}`
}

function startOfToday(now: number): number {
  return new Date(now).setHours(0, 0, 0, 0)
}

export function PluginTaskDueDate({
  due,
  closed,
  onChange
}: {
  due: PluginTaskDue | null
  /** A finished task is never shown as overdue. */
  closed: boolean
  /** Absent: shown without a picker. */
  onChange?: (due: PluginTaskDue | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const today = useNowSnapshot(60_000, startOfToday)
  // Why true: the popover mounts on the first press.
  const [open, setOpen] = useState(true)

  const at = due ? localDay(due) : null
  const overdue = at !== null && !closed && at.getTime() < today
  const Icon = overdue ? CalendarClock : CalendarDays
  const format = at?.getFullYear() === new Date(today).getFullYear() ? THIS_YEAR : OTHER_YEAR
  const label = at
    ? [
        uiDateTimeFormat(format, locale).format(at),
        ...(due?.time ? [uiDateTimeFormat(TIME, locale).format(at)] : [])
      ].join(', ')
    : t('overhedge.taskSources.edit.noDue', 'No due date')
  const tone = overdue
    ? 'text-destructive'
    : at
      ? 'text-foreground'
      : 'text-muted-foreground'
  const content = (
    <span className={cn('flex items-center gap-1', tone)}>
      <Icon aria-hidden className="size-3" />
      <span>{label}</span>
      {overdue ? (
        <span className="sr-only">{t('overhedge.taskSources.edit.overdue', 'Overdue')}</span>
      ) : null}
    </span>
  )

  if (!onChange) {
    return <span className="flex h-6 items-center text-xs">{content}</span>
  }
  const pick = (next: PluginTaskDue | null): void => {
    setOpen(false)
    onChange(next)
  }
  return (
    <PluginTaskOverlayButton variant="outline" popup="dialog" label={content}>
      {(trigger) => (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent align="start" className="w-72">
            <div className="space-y-2 p-3">
              <MonthCalendar
                selected={at ?? new Date(today)}
                unset={!at}
                today={new Date(today)}
                autoFocus
                onSelect={(day) =>
                  pick({ date: calendarDate(day), ...(due?.time ? { time: due.time } : {}) })
                }
              />
              {due ? (
                <Button variant="ghost" size="xs" className="w-full" onClick={() => pick(null)}>
                  {t('overhedge.taskSources.edit.clearDue', 'Clear due date')}
                </Button>
              ) : null}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </PluginTaskOverlayButton>
  )
}
