// Overhedge: the `/help` panel's body: every command this Claude chat can run, grouped, with a
// filter. Picking a runnable one puts it in the chat's composer; terminal-only ones say where the
// same thing lives in Orca. See OVERHEDGE.md, "Claude Code panels".
import { useMemo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { AgentSessionSlashCommand } from '../../../../../shared/agent-session/agent-session-wire'
import {
  CLAUDE_HELP_GROUP_ORDER,
  claudeHelpEntries,
  filterClaudeHelpEntries,
  type ClaudeHelpEntry,
  type ClaudeHelpGroup
} from '../../../../../shared/chat-routing/claude-chat-help'

function useGroupTitle(): (group: ClaudeHelpGroup) => string {
  const t = useTranslate()
  return (group) =>
    group === 'orca'
      ? t('overhedge.claudePanels.help.groupOrca', 'Run by Orca')
      : group === 'claude'
        ? t('overhedge.claudePanels.help.groupClaude', 'Claude Code')
        : group === 'custom'
          ? t('overhedge.claudePanels.help.groupCustom', 'Your and plugin commands')
          : group === 'skill'
            ? t('overhedge.claudePanels.help.groupSkill', 'Skills')
            : t('overhedge.claudePanels.help.groupTerminal', 'Terminal only (not in chat)')
}

function EntryRow({
  entry,
  onPick
}: {
  entry: ClaudeHelpEntry
  onPick?: (text: string) => void
}): React.JSX.Element {
  const runnable = entry.group !== 'terminal' && onPick !== undefined
  const body = (
    <>
      <span className="font-mono text-xs text-foreground">
        /{entry.name}
        {entry.argumentHint ? (
          <span className="ml-1.5 text-muted-foreground">{entry.argumentHint}</span>
        ) : null}
      </span>
      {entry.description ? (
        <span className="mt-0.5 block text-xs text-muted-foreground">{entry.description}</span>
      ) : null}
    </>
  )
  return runnable ? (
    <li>
      <button
        type="button"
        className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
        onClick={() => onPick(`/${entry.name} `)}
      >
        {body}
      </button>
    </li>
  ) : (
    <li className="px-2 py-1.5">{body}</li>
  )
}

export function OverhedgeClaudeHelpView({
  commands,
  onPick,
  initialQuery = ''
}: {
  commands: readonly AgentSessionSlashCommand[] | undefined
  /** Puts a command in the chat's composer; absent leaves the list read-only. */
  onPick?: (text: string) => void
  initialQuery?: string
}): React.JSX.Element {
  const t = useTranslate()
  const title = useGroupTitle()
  const [query, setQuery] = useState(initialQuery)
  const entries = useMemo(() => claudeHelpEntries(commands), [commands])
  const shown = useMemo(() => filterClaudeHelpEntries(entries, query), [entries, query])
  return (
    <div className="space-y-3">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('overhedge.claudePanels.help.filter', 'Filter commands')}
        aria-label={t('overhedge.claudePanels.help.filter', 'Filter commands')}
      />
      {commands === undefined ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'overhedge.claudePanels.help.noCatalog',
            "Claude's own commands show here once this chat has listed them (open the / menu once)."
          )}
        </p>
      ) : null}
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t('overhedge.claudePanels.help.none', 'No command matches.')}
        </p>
      ) : (
        CLAUDE_HELP_GROUP_ORDER.map((group) => {
          const members = shown.filter((entry) => entry.group === group)
          return members.length === 0 ? null : (
            <section key={group} className="space-y-1">
              <h3
                className={cn(
                  'px-2 text-xs font-medium text-muted-foreground',
                  group === 'terminal' && 'pt-1'
                )}
              >
                {title(group)}
                <span className="ml-1.5 tabular-nums">{members.length}</span>
              </h3>
              <ul className="space-y-0.5">
                {members.map((entry) => (
                  <EntryRow key={entry.name} entry={entry} {...(onPick ? { onPick } : {})} />
                ))}
              </ul>
            </section>
          )
        })
      )}
    </div>
  )
}
