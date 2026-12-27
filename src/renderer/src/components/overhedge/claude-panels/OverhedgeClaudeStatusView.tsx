// Overhedge: the body of the `/status` panel, what Claude Code's terminal `/status` shows for this
// chat. Read-only; paths and ids are selectable text. See OVERHEDGE.md, "Claude Code panels".
import type { ReactNode } from 'react'
import { Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  OverhedgeClaudeStatus,
  OverhedgeClaudeStatusMcpServer
} from '../../../../../shared/rpc-contract/overhedge-claude-status-params'
import type { ClaudeStatusView } from './claude-status-client'

const DOT_CLASS: Record<string, string> = {
  connected: 'bg-status-success',
  'needs-auth': 'bg-status-warning',
  failed: 'bg-destructive'
}

function Row({
  label,
  children,
  mono = false
}: {
  label: string
  children: ReactNode
  mono?: boolean
}): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-0.5 py-1.5 @md:grid-cols-[9.5rem_minmax(0,1fr)] @md:gap-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('min-w-0 text-sm break-words select-text', mono && 'font-mono text-xs')}>
        {children}
      </dd>
    </div>
  )
}

function joined(parts: readonly (string | undefined | false)[]): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' \u00b7 ')
}

function McpServers({
  servers,
  openMcp
}: {
  servers: readonly OverhedgeClaudeStatusMcpServer[] | undefined
  openMcp?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-1.5">
      {servers && servers.length > 0 ? (
        <ul className="space-y-1">
          {servers.map((server) => (
            <li key={server.name} className="flex min-w-0 items-center gap-2 text-sm">
              <span
                aria-hidden
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  DOT_CLASS[server.status] ?? 'bg-muted-foreground/40'
                )}
              />
              <span className="min-w-0 truncate">{server.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{server.status}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t('overhedge.claudePanels.status.noMcp', 'No MCP servers reported.')}
        </p>
      )}
      {openMcp ? (
        <Button variant="outline" size="sm" onClick={openMcp}>
          <Server />
          {t('overhedge.claudePanels.status.manageMcp', 'Manage MCP servers')}
        </Button>
      ) : null}
    </div>
  )
}

export function OverhedgeClaudeStatusBody({
  status,
  openMcp
}: {
  status: OverhedgeClaudeStatus
  openMcp?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const model = status.model ?? status.chosenModel
  return (
    <div className="@container space-y-3">
      {status.running ? null : (
        <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {t(
            'overhedge.claudePanels.status.notRunning',
            "Claude isn't running in this chat. It starts with your next message; until then this shows what Orca has chosen for it."
          )}
        </p>
      )}
      <dl className="divide-y divide-border">
        {status.version ? (
          <Row label={t('overhedge.claudePanels.status.version', 'Claude Code')}>
            {status.version}
          </Row>
        ) : null}
        {model ? (
          <Row label={t('overhedge.claudePanels.status.model', 'Model')}>
            {joined([
              model,
              status.chosenModel && status.model && status.chosenModel !== status.model
                ? t('overhedge.claudePanels.status.chosen', 'chosen: {{value0}}', {
                    value0: status.chosenModel
                  })
                : undefined,
              status.effort
                ? t('overhedge.claudePanels.status.effort', 'effort {{value0}}', {
                    value0: status.effort
                  })
                : undefined,
              status.fastMode ? t('overhedge.claudePanels.status.fast', 'Fast mode') : undefined
            ])}
          </Row>
        ) : null}
        {status.permissionMode ? (
          <Row label={t('overhedge.claudePanels.status.permissionMode', 'Permission mode')}>
            {status.permissionMode}
          </Row>
        ) : null}
        {status.account || status.orcaAccount ? (
          <Row label={t('overhedge.claudePanels.status.account', 'Account')}>
            <span className="block">
              {joined([
                status.account?.email,
                status.account?.plan,
                status.account?.organization,
                status.account?.provider
              ]) || status.orcaAccount}
            </span>
            {status.account && status.orcaAccount ? (
              <span className="block text-xs text-muted-foreground">
                {t('overhedge.claudePanels.status.orcaAccount', 'Orca account: {{value0}}', {
                  value0: status.orcaAccount
                })}
              </span>
            ) : null}
          </Row>
        ) : null}
        {status.cwd ? (
          <Row label={t('overhedge.claudePanels.status.cwd', 'Folder')} mono>
            {status.cwd}
          </Row>
        ) : null}
        {status.additionalDirectories?.length ? (
          <Row label={t('overhedge.claudePanels.status.extraFolders', 'Extra folders')} mono>
            {status.additionalDirectories.map((directory) => (
              <span key={directory} className="block">
                {directory}
              </span>
            ))}
          </Row>
        ) : null}
        {status.outputStyle ? (
          <Row label={t('overhedge.claudePanels.status.outputStyle', 'Output style')}>
            {status.outputStyle}
          </Row>
        ) : null}
        {status.claudeSessionId ? (
          <Row label={t('overhedge.claudePanels.status.claudeSession', 'Claude session')} mono>
            {status.claudeSessionId}
          </Row>
        ) : null}
        <Row label={t('overhedge.claudePanels.status.orcaChat', 'Orca chat')} mono>
          {status.sessionId}
        </Row>
        {status.configDir ? (
          <Row label={t('overhedge.claudePanels.status.configDir', 'Config folder')} mono>
            {status.configDir}
          </Row>
        ) : null}
        {status.running ? (
          <Row label={t('overhedge.claudePanels.status.mcp', 'MCP servers')}>
            <McpServers servers={status.mcpServers} {...(openMcp ? { openMcp } : {})} />
          </Row>
        ) : null}
      </dl>
    </div>
  )
}

/** The panel's body for each load state. */
export function OverhedgeClaudeStatusView({
  view,
  openMcp
}: {
  view: ClaudeStatusView
  openMcp?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  if (view.kind === 'answer') {
    return <OverhedgeClaudeStatusBody status={view.status} {...(openMcp ? { openMcp } : {})} />
  }
  const text =
    view.kind === 'loading'
      ? t('overhedge.claudePanels.status.loading', "Reading this chat's status...")
      : view.kind === 'unsupported'
        ? t(
            'overhedge.claudePanels.status.unsupported',
            'The computer this chat runs on has an Orca without this panel. Send /status again to send it there instead.'
          )
        : t('overhedge.claudePanels.status.unreachable', "Couldn't read the status: {{value0}}", {
            value0: view.error
          })
  return (
    <p
      className={cn(
        'py-6 text-center text-sm text-muted-foreground',
        view.kind === 'unreachable' && 'text-destructive'
      )}
    >
      {text}
    </p>
  )
}
