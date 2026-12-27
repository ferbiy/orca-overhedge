// Overhedge: one host in the version popover: its Overhedge build, then the tools it told us about.
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { UpdateNoticeTool } from '../../../../../shared/update-notices/update-notice-contract'
import { Button } from '../../ui/button'
import { runNeedsPerson } from './update-badge-summary'

export type HostOverhedgeBuild = { build: number; available: number | null }

function toolState(tool: UpdateNoticeTool, t: Translate): string | null {
  switch (tool.run?.outcome) {
    case 'running':
      return t('overhedge.updateNotices.stateRunning', 'Updating...')
    case 'failed':
      return t('overhedge.updateNotices.stateFailed', 'Update failed')
    case 'action-required':
      return t('overhedge.updateNotices.stateAction', 'Installed, steps left for you')
    case 'succeeded':
    case undefined:
      return tool.updateAvailable
        ? t('overhedge.updateNotices.stateAvailable', '{{version}} is available', {
            version: tool.available
          })
        : null
  }
}

function VersionRow({
  name,
  version,
  state,
  attention = false,
  onShow
}: {
  name: string
  version: string
  state: string | null
  attention?: boolean
  onShow: (() => void) | null
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <li className="flex min-h-8 items-center gap-2 px-3 py-1">
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-baseline gap-2 text-sm">
          <span className="truncate">{name}</span>
          <span className="max-w-[60%] shrink-0 truncate text-xs text-muted-foreground tabular-nums">
            {version}
          </span>
        </p>
        {state ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              aria-hidden
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                attention ? 'bg-status-warning-text' : 'bg-theme-accent'
              )}
            />
            <span className="min-w-0 truncate">{state}</span>
          </p>
        ) : null}
      </div>
      {state && onShow ? (
        <Button
          variant="outline"
          size="xs"
          onClick={onShow}
          aria-label={t('overhedge.updateNotices.showTool', 'Show the update of {{name}}', {
            name
          })}
        >
          {t('overhedge.updateNotices.show', 'Show')}
        </Button>
      ) : null}
    </li>
  )
}

export function UpdateHostSection({
  name,
  offline,
  overhedge,
  tools,
  onShowOverhedge,
  onShowTool
}: {
  name: string
  offline: boolean
  overhedge: HostOverhedgeBuild | null
  tools: readonly UpdateNoticeTool[]
  /** Null where the build is updated by hand. */
  onShowOverhedge: (() => void) | null
  onShowTool: (id: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (!overhedge && tools.length === 0) {
    return null
  }
  return (
    <section
      aria-label={name}
      className="border-border not-first:mt-1.5 not-first:border-t not-first:pt-1.5"
    >
      <h3 className="flex items-baseline gap-2 px-3 py-1 text-xs font-medium text-muted-foreground">
        <span className="truncate">{name}</span>
        {offline ? (
          <span className="shrink-0 font-normal">
            {t('overhedge.updateNotices.offline', 'not connected')}
          </span>
        ) : null}
      </h3>
      <ul>
        {overhedge ? (
          <VersionRow
            name="Overhedge"
            version={t('overhedge.updateNotices.build', 'build {{build}}', {
              build: overhedge.build
            })}
            state={
              overhedge.available === null
                ? null
                : t('overhedge.updateNotices.buildAvailable', 'build {{build}} is available', {
                    build: overhedge.available
                  })
            }
            onShow={onShowOverhedge}
          />
        ) : null}
        {tools.map((tool) => (
          <VersionRow
            key={tool.id}
            name={tool.name}
            version={tool.installed}
            state={toolState(tool, t)}
            attention={runNeedsPerson(tool)}
            onShow={() => onShowTool(tool.id)}
          />
        ))}
      </ul>
    </section>
  )
}
