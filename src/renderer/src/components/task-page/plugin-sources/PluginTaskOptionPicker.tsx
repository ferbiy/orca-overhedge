// Overhedge: search and toggle tags or people of a plugin task; see
// docs/reference/plugin-authoring.md "Editing a task".
import type React from 'react'
import { useEffect, useState } from 'react'
import { Check, LoaderCircle, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PluginStatusColorDot } from '@/components/plugins/status-color/PluginStatusColorDot'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { PluginTaskFieldOption } from '../../../../../shared/plugins/tasks/plugin-task-edit-schema'
import { PluginTaskOverlayButton } from './PluginTaskOverlayButton'
import {
  cachedPluginTaskOptions,
  loadPluginTaskOptions,
  type PluginTaskOptionRequest
} from './plugin-task-option-cache'

const MAX_SHOWN = 50

type PickerProps = {
  request: PluginTaskOptionRequest
  label: string
  searchLabel: string
  selected: readonly PluginTaskFieldOption[]
  onToggle: (option: PluginTaskFieldOption, selected: boolean) => void
  /** Offers the typed text as a new option. */
  onCreate?: (label: string) => void
}

export function PluginTaskOptionPicker(props: PickerProps): React.JSX.Element {
  return (
    <PluginTaskOverlayButton
      variant="ghost-muted"
      popup="dialog"
      label={
        <>
          <Plus />
          {props.label}
        </>
      }
    >
      {(trigger) => (
        <Popover defaultOpen>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent align="start" className="w-64">
            <PluginTaskOptionList {...props} />
          </PopoverContent>
        </Popover>
      )}
    </PluginTaskOverlayButton>
  )
}

/** Mounted with the open popover, so nothing is asked for until then. */
function PluginTaskOptionList({
  request,
  searchLabel,
  selected,
  onToggle,
  onCreate
}: PickerProps): React.JSX.Element {
  const t = useTranslate()
  const { target, itemId, field, scope } = request
  const [options, setOptions] = useState(() => cachedPluginTaskOptions(request))
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')

  // Why attempt in the deps: "Try again" bumps it.
  useEffect(() => {
    let current = true
    setError(null)
    loadPluginTaskOptions({ target, itemId, field, scope }).then(
      (loaded) => current && setOptions(loaded),
      (caught: unknown) =>
        current && setError(caught instanceof Error ? caught.message : String(caught))
    )
    return () => {
      current = false
    }
  }, [target, itemId, field, scope, attempt])

  if (error) {
    return (
      <div className="space-y-2 p-3 text-xs">
        <p role="alert" className="text-destructive">
          {error}
        </p>
        <Button variant="outline" size="xs" onClick={() => setAttempt((value) => value + 1)}>
          {t('overhedge.taskSources.retry', 'Try again')}
        </Button>
      </div>
    )
  }

  const wanted = query.trim().toLowerCase()
  const matching = (options ?? []).filter((option) => option.label.toLowerCase().includes(wanted))
  const canCreate =
    onCreate !== undefined &&
    options !== undefined &&
    wanted !== '' &&
    ![...options, ...selected].some((option) => option.label.toLowerCase() === wanted)
  return (
    <Command shouldFilter={false} density="menu">
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder={searchLabel}
      />
      <CommandList className="max-h-64">
        {options === undefined ? (
          <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
            <LoaderCircle className="size-3.5 animate-spin" />
            {t('overhedge.taskSources.edit.loadingOptions', 'Loading…')}
          </div>
        ) : (
          <>
            {matching.length === 0 && !canCreate ? (
              <CommandEmpty>
                {t('overhedge.taskSources.edit.noOptions', 'No matches.')}
              </CommandEmpty>
            ) : null}
            <CommandGroup>
              {matching.slice(0, MAX_SHOWN).map((option) => {
                const isSelected = selected.some((entry) => entry.value === option.value)
                return (
                  <CommandItem
                    key={option.value}
                    value={`option:${option.value}`}
                    onSelect={() => onToggle(option, isSelected)}
                  >
                    <Check className={cn('size-3.5', !isSelected && 'opacity-0')} />
                    <PluginStatusColorDot color={option.color} />
                    <span className="truncate">{option.label}</span>
                    {isSelected ? (
                      <span className="sr-only">
                        {t('overhedge.taskSources.edit.selected', 'Selected')}
                      </span>
                    ) : null}
                  </CommandItem>
                )
              })}
              {canCreate ? (
                <CommandItem
                  value="create"
                  onSelect={() => {
                    onCreate(query.trim())
                    setQuery('')
                  }}
                >
                  <Plus className="size-3.5" />
                  <span className="truncate">
                    {t('overhedge.taskSources.edit.create', 'Create “{{value0}}”', {
                      value0: query.trim()
                    })}
                  </span>
                </CommandItem>
              ) : null}
            </CommandGroup>
            {matching.length > MAX_SHOWN ? (
              <p className="px-3 pb-2 text-2xs text-muted-foreground">
                {t(
                  'overhedge.taskSources.edit.moreOptions',
                  'Showing {{value0}} of {{value1}}. Type to narrow the list.',
                  { value0: MAX_SHOWN, value1: matching.length }
                )}
              </p>
            ) : null}
          </>
        )}
      </CommandList>
    </Command>
  )
}
