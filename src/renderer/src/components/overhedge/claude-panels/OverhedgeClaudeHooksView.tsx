// Overhedge: the `/hooks` panel's body: every hook Claude runs for this chat, grouped by event,
// with its matcher, what it runs and the file it comes from; then the settings files Claude reads,
// each with "Open in editor". Read-only: editing happens in Orca's editor. See OVERHEDGE.md.
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type {
  OverhedgeClaudeHook,
  OverhedgeClaudeHooks,
  OverhedgeClaudeHooksScope,
  OverhedgeClaudeHooksSource
} from '../../../../../shared/rpc-contract/overhedge-claude-hooks-params'
import type { ClaudePanelRead } from './claude-panel-read'

function scopeLabel(t: Translate, scope: OverhedgeClaudeHooksScope, plugin?: string): string {
  switch (scope) {
    case 'managed':
      return t('overhedge.claudePanels.hooks.scopeManaged', 'Managed settings')
    case 'user':
      return t('overhedge.claudePanels.hooks.scopeUser', 'Your account settings')
    case 'project':
      return t('overhedge.claudePanels.hooks.scopeProject', 'Project settings (shared)')
    case 'local':
      return t('overhedge.claudePanels.hooks.scopeLocal', 'Project settings, only you')
    case 'plugin':
      return t('overhedge.claudePanels.hooks.scopePlugin', 'Plugin {{value0}}', {
        value0: plugin ?? ''
      })
  }
}

type KeyedHook = { key: string; hook: OverhedgeClaudeHook }

/** Events in file order, each hook keyed by its place in the answer (hooks have no ids). */
function groupByEvent(hooks: readonly OverhedgeClaudeHook[]): [string, KeyedHook[]][] {
  const groups = new Map<string, KeyedHook[]>()
  let place = 0
  for (const hook of hooks) {
    place += 1
    const keyed = { key: `${hook.path}#${place}`, hook }
    groups.set(hook.event, [...(groups.get(hook.event) ?? []), keyed])
  }
  return [...groups]
}

function HookRow({ hook }: { hook: OverhedgeClaudeHook }): React.JSX.Element {
  const t = useTranslate()
  return (
    <li className="space-y-1 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        <span className="rounded border border-border px-1.5 font-mono">
          {hook.matcher ?? t('overhedge.claudePanels.hooks.everyMatch', 'every match')}
        </span>
        <span>{hook.type}</span>
        {hook.timeout === undefined ? null : (
          <span>
            {t('overhedge.claudePanels.hooks.timeout', 'timeout {{value0}} s', {
              value0: hook.timeout
            })}
          </span>
        )}
        <span>{scopeLabel(t, hook.scope, hook.plugin)}</span>
      </div>
      {hook.detail ? (
        <pre className="font-mono text-xs break-words whitespace-pre-wrap select-text">
          {hook.detail}
        </pre>
      ) : null}
    </li>
  )
}

function SourceRow({
  source,
  onOpen
}: {
  source: OverhedgeClaudeHooksSource
  onOpen?: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const facts = !source.exists
    ? t('overhedge.claudePanels.hooks.sourceMissing', 'Not created yet')
    : source.error
      ? t('overhedge.claudePanels.hooks.sourceError', "Couldn't read it: {{value0}}", {
          value0: source.error
        })
      : t('overhedge.claudePanels.hooks.sourceCount', 'Hooks: {{value0}}', { value0: source.count })
  return (
    <li className="flex min-w-0 flex-col items-start gap-2 py-2 @md:flex-row @md:justify-between">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted-foreground">
          {scopeLabel(t, source.scope, source.plugin)}
        </div>
        <div className="font-mono text-xs break-all select-text">{source.path}</div>
        <div
          className={source.error ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
        >
          {facts}
          {source.disablesAll
            ? ` \u00b7 ${t('overhedge.claudePanels.hooks.disablesAll', 'turns all hooks off')}`
            : ''}
        </div>
      </div>
      {source.exists && onOpen ? (
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => onOpen(source.path)}
        >
          <FileText />
          {t('overhedge.claudePanels.hooks.open', 'Open in editor')}
        </Button>
      ) : null}
    </li>
  )
}

export function OverhedgeClaudeHooksBody({
  hooks,
  onOpen
}: {
  hooks: OverhedgeClaudeHooks
  onOpen?: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const open = onOpen ? { onOpen } : {}
  return (
    <div className="@container space-y-4">
      {hooks.allDisabled ? (
        <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {t(
            'overhedge.claudePanels.hooks.allDisabled',
            'A settings file sets disableAllHooks, so Claude runs none of these.'
          )}
        </p>
      ) : null}
      {hooks.hooks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('overhedge.claudePanels.hooks.none', 'Claude runs no hooks in this chat.')}
        </p>
      ) : (
        groupByEvent(hooks.hooks).map(([event, members]) => (
          <section key={event} className="space-y-0.5">
            <h3 className="text-xs font-medium text-muted-foreground">
              {event}
              <span className="ml-1.5 tabular-nums">{members.length}</span>
            </h3>
            <ul className="divide-y divide-border">
              {members.map(({ key, hook }) => (
                <HookRow key={key} hook={hook} />
              ))}
            </ul>
          </section>
        ))
      )}
      {hooks.more ? (
        <p className="text-xs text-muted-foreground">
          {t('overhedge.claudePanels.hooks.more', 'and {{value0}} more', { value0: hooks.more })}
        </p>
      ) : null}
      <section className="space-y-0.5">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('overhedge.claudePanels.hooks.sources', 'Where hooks are set')}
        </h3>
        <ul className="divide-y divide-border">
          {hooks.sources.map((source) => (
            <SourceRow key={source.path} source={source} {...open} />
          ))}
        </ul>
      </section>
    </div>
  )
}

export function OverhedgeClaudeHooksView({
  view,
  onOpen
}: {
  view: ClaudePanelRead<OverhedgeClaudeHooks>
  onOpen?: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (view.kind === 'answer') {
    return <OverhedgeClaudeHooksBody hooks={view.value} {...(onOpen ? { onOpen } : {})} />
  }
  const text =
    view.kind === 'loading'
      ? t('overhedge.claudePanels.hooks.loading', 'Reading the hooks...')
      : view.kind === 'unsupported'
        ? t(
            'overhedge.claudePanels.hooks.unsupported',
            'The computer this chat runs on has an Orca without this panel. Send /hooks again to send it there instead.'
          )
        : t('overhedge.claudePanels.hooks.unreachable', "Couldn't read the hooks: {{value0}}", {
            value0: view.error
          })
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>
}
