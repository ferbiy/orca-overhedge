// Overhedge: another tool's update on one host, from "is available" to how it ended. Presentational.
import { useState, type ReactNode } from 'react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { quotePowerShellLiteral } from '../../../../../shared/shell/launch/powershell-native-argument'
import { quotePosixShellUnlessPlain } from '../../../../../shared/shell/launch/shell-argument-quoting'
import type {
  UpdateNoticeCommandProblem,
  UpdateNoticeRun,
  UpdateNoticeTool
} from '../../../../../shared/update-notices/update-notice-contract'
import { Button } from '../../ui/button'
import { Progress } from '../../ui/progress'
import { UpdateNoticeCard } from './UpdateNoticeCard'

function cardTitle(tool: UpdateNoticeTool, t: Translate): string {
  const values = { name: tool.name, version: tool.run?.version ?? tool.available }
  switch (tool.run?.outcome) {
    case 'running':
      return t('overhedge.updateNotices.titleRunning', 'Updating {{name}} to {{version}}', values)
    case 'succeeded':
      return t('overhedge.updateNotices.titleDone', '{{name}} {{version}} is installed', values)
    case 'action-required':
      return t('overhedge.updateNotices.titleAction', 'Installed, now do these steps')
    case 'failed':
      return t(
        'overhedge.updateNotices.titleFailed',
        '{{name}} {{version}} was not installed',
        values
      )
    case undefined:
      return t('overhedge.updateNotices.title', '{{name}} {{version}} is available', values)
  }
}

function cardDetail(tool: UpdateNoticeTool, host: string, t: Translate): string {
  if (tool.run?.outcome === 'action-required') {
    return t('overhedge.updateNotices.detailAction', '{{name}} {{version}} on {{host}}', {
      name: tool.name,
      version: tool.run.version,
      host
    })
  }
  return tool.run
    ? t('overhedge.updateNotices.detailHost', 'On {{host}}', { host })
    : t('overhedge.updateNotices.detail', 'On {{host}}, you have {{installed}}', {
        host,
        installed: tool.installed
      })
}

function Steps({ steps }: { steps: readonly string[] }): React.JSX.Element {
  return (
    <ol className="list-decimal space-y-1 ps-5 text-sm wrap-anywhere select-text">
      {[...new Set(steps)].map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  )
}

function RunProgress({ run }: { run: UpdateNoticeRun }): React.JSX.Element {
  const t = useTranslate()
  const { progress } = run
  const label = progress?.label || t('overhedge.updateNotices.working', 'Working...')
  return (
    <div className="flex flex-col gap-1.5">
      {progress ? (
        <Progress
          aria-label={label}
          value={Math.min(100, Math.round((progress.step / progress.steps) * 100))}
        />
      ) : null}
      <p className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span className="min-w-0 wrap-anywhere">{label}</span>
        {progress ? (
          <span className="shrink-0 tabular-nums">
            {t('overhedge.updateNotices.step', '{{step}} of {{steps}}', {
              step: Math.min(progress.step, progress.steps),
              steps: progress.steps
            })}
          </span>
        ) : null}
      </p>
    </div>
  )
}

function failureText(run: UpdateNoticeRun, t: Translate): string {
  if (run.reason) {
    return run.reason
  }
  return run.exitCode === null
    ? t(
        'overhedge.updateNotices.failedNoCode',
        'The update stopped before it finished. Its terminal was closed or the host restarted.'
      )
    : t('overhedge.updateNotices.failedCode', 'The update command ended with code {{code}}.', {
        code: run.exitCode
      })
}

function commandProblemText(problem: UpdateNoticeCommandProblem, t: Translate): string {
  return problem === 'windows-program'
    ? t(
        'overhedge.updateNotices.windowsProgram',
        'On Windows, Orca runs only .exe programs. Run this command yourself.'
      )
    : t(
        'overhedge.updateNotices.windowsArguments',
        'On Windows, Orca cannot pass these arguments exactly as written. Run this command yourself.'
      )
}

/** Quoted as the shell of the host that runs it would need. */
function commandText(command: readonly string[]): string {
  const windows = /^(?:[a-z]:|\\\\)/i.test(command[0] ?? '')
  return command
    .map((word) =>
      windows
        ? /^[\w./:\\-]+$/.test(word)
          ? word
          : quotePowerShellLiteral(word)
        : quotePosixShellUnlessPlain(word)
    )
    .join(' ')
}

function CommandNote({
  tool,
  command,
  host
}: {
  tool: UpdateNoticeTool
  command: readonly string[]
  host: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground">
        {tool.commandProblem
          ? t('overhedge.updateNotices.commandByHand', "The tool's update command on {{host}}:", {
              host
            })
          : t('overhedge.updateNotices.command', 'Update runs this command on {{host}}:', {
              host
            })}
      </p>
      <code
        dir="ltr"
        className="rounded-md border border-border bg-muted/30 px-2 py-1.5 font-mono text-xs whitespace-pre-wrap wrap-anywhere select-text"
      >
        {commandText(command)}
      </code>
      {tool.commandProblem ? (
        <p className="text-xs text-foreground">{commandProblemText(tool.commandProblem, t)}</p>
      ) : null}
    </div>
  )
}

export function ToolUpdateCard({
  tool,
  host,
  offline,
  starting,
  choosing,
  changed,
  ready,
  error,
  terminal,
  onStart,
  onChoose,
  onDismiss,
  onOpenRelease
}: {
  tool: UpdateNoticeTool
  host: string
  offline: boolean
  starting: boolean
  /** An answer is on its way to the command. */
  choosing: boolean
  /** The version or command was replaced while this card was open. */
  changed: boolean
  /** False right after that, so a click meant for the old one does nothing. */
  ready: boolean
  /** Why the last click on Update did nothing. */
  error: string | null
  /** The run's terminal; it takes the keyboard only when clicked. */
  terminal: (() => ReactNode) | null
  onStart: () => void
  onChoose: (input: string) => void
  onDismiss: () => void
  onOpenRelease: ((event: React.MouseEvent) => void) | null
}): React.JSX.Element {
  const t = useTranslate()
  const { run, command } = tool
  const [details, setDetails] = useState<{ view: string; open: boolean } | null>(null)
  const view = `${run?.runId}:${run?.outcome}`
  // The person's choice holds until the run ends; a failure then opens the terminal by itself.
  const chosen = details?.view === view ? details.open : null
  const detailsOpen = chosen ?? run?.outcome === 'failed'
  const startable = command !== undefined && tool.updateAvailable
  const showsCommand = startable && (run === null || run.outcome === 'failed')
  const offersStart = showsCommand && !tool.commandProblem
  const upcomingSteps = run === null ? (tool.manualSteps ?? []) : []
  return (
    <UpdateNoticeCard
      ariaLabel={t('overhedge.updateNotices.cardLabel', '{{name}} update on {{host}}', {
        name: tool.name,
        host
      })}
      title={cardTitle(tool, t)}
      detail={cardDetail(tool, host, t)}
      notes={run === null ? tool.notes : ''}
      dismissLabel={
        run === null
          ? t('overhedge.updateNotices.dismissVersion', 'Dismiss until the next version')
          : t('overhedge.updateNotices.dismiss', 'Dismiss')
      }
      onDismiss={run?.outcome === 'action-required' ? null : onDismiss}
      onOpenRelease={run === null ? onOpenRelease : null}
    >
      {run?.outcome === 'running' ? <RunProgress run={run} /> : null}
      {run?.outcome === 'failed' ? (
        <p className="text-xs text-destructive wrap-anywhere">{failureText(run, t)}</p>
      ) : null}
      {run?.outcome === 'action-required' ? (
        run.manualSteps.length > 0 ? (
          <Steps steps={run.manualSteps} />
        ) : (
          <p className="text-sm wrap-anywhere">
            {run.progress?.label ||
              t(
                'overhedge.updateNotices.noSteps',
                'The tool did not list the steps. Its output is under Show details.'
              )}
          </p>
        )
      ) : null}
      {upcomingSteps.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">
            {t('overhedge.updateNotices.stepsAfter', 'After the update you will need to:')}
          </p>
          <Steps steps={upcomingSteps} />
        </div>
      ) : null}
      {offline ? (
        <p className="text-xs text-muted-foreground">
          {run?.outcome === 'running'
            ? t(
                'overhedge.updateNotices.offlineRunning',
                '{{host}} is not connected. The update keeps running there.',
                { host }
              )
            : t('overhedge.updateNotices.offlineCard', '{{host}} is not connected.', { host })}
        </p>
      ) : null}
      {offersStart && changed ? (
        <p role="status" className="text-xs text-status-warning-text">
          {t(
            'overhedge.updateNotices.changedOpen',
            'This update changed while it was open. Check the version and the command again.'
          )}
        </p>
      ) : null}
      {showsCommand ? <CommandNote tool={tool} command={command} host={host} /> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive wrap-anywhere">
          {error}
        </p>
      ) : null}
      {run && terminal ? (
        <div className="flex flex-col gap-2">
          <Button
            variant="ghost-muted"
            size="xs"
            className="-ms-2 self-start"
            aria-expanded={detailsOpen}
            onClick={() => setDetails({ view, open: !detailsOpen })}
          >
            {detailsOpen
              ? t('overhedge.updateNotices.hideDetails', 'Hide details')
              : t('overhedge.updateNotices.showDetails', 'Show details')}
          </Button>
          {detailsOpen ? (
            <div className="h-52 overflow-hidden rounded-md border border-border">{terminal()}</div>
          ) : null}
        </div>
      ) : null}
      {run?.outcome === 'running' && run.choices?.length ? (
        <div className="flex flex-wrap gap-2">
          {run.choices.map(({ label, input }, index) => (
            <Button
              key={input}
              variant={index === 0 ? 'default' : 'outline'}
              size="sm"
              className="flex-1"
              disabled={choosing || offline}
              onClick={() => onChoose(input)}
            >
              {label}
            </Button>
          ))}
        </div>
      ) : null}
      {offersStart ? (
        <Button
          variant="default"
          size="sm"
          className="w-full"
          disabled={starting || offline || !ready}
          onClick={onStart}
        >
          {run
            ? t('overhedge.updateNotices.retry', 'Try again')
            : t('overhedge.updateNotices.update', 'Update')}
        </Button>
      ) : null}
      {run?.outcome === 'action-required' ? (
        <Button
          variant="default"
          size="sm"
          className="w-full"
          disabled={offline}
          onClick={onDismiss}
        >
          {t('overhedge.updateNotices.stepsDone', 'I did these steps')}
        </Button>
      ) : null}
    </UpdateNoticeCard>
  )
}
