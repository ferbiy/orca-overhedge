// Overhedge: the `/memory` panel's body: the CLAUDE.md files Claude reads for this chat, in its
// reading order, and its auto memory notes; each with a preview and "Open in editor". Read-only:
// editing happens in Orca's editor. See OVERHEDGE.md, "Claude Code panels".
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import type {
  OverhedgeClaudeMemory,
  OverhedgeClaudeMemoryFile,
  OverhedgeClaudeMemoryScope
} from '../../../../../shared/rpc-contract/overhedge-claude-memory-params'
import type { ClaudePanelRead } from './claude-panel-read'

function scopeLabel(t: Translate, scope: OverhedgeClaudeMemoryScope): string {
  switch (scope) {
    case 'managed':
      return t('overhedge.claudePanels.memory.scopeManaged', 'Managed (whole organization)')
    case 'user':
      return t('overhedge.claudePanels.memory.scopeUser', 'Your account (every project)')
    case 'parent':
      return t('overhedge.claudePanels.memory.scopeParent', 'Folder above this project')
    case 'project':
      return t('overhedge.claudePanels.memory.scopeProject', 'This project (shared)')
    case 'project-dir':
      return t('overhedge.claudePanels.memory.scopeProjectDir', 'This project (.claude folder)')
    case 'local':
      return t('overhedge.claudePanels.memory.scopeLocal', 'This project, only you')
    case 'auto':
      return t('overhedge.claudePanels.memory.scopeAuto', 'Auto memory note')
  }
}

export function formatMemoryBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
}

function MemoryFileRow({
  file,
  onOpen
}: {
  file: OverhedgeClaudeMemoryFile
  onOpen?: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const facts = file.exists
    ? [
        file.bytes === undefined ? undefined : formatMemoryBytes(file.bytes),
        file.modifiedAt === undefined
          ? undefined
          : new Date(file.modifiedAt).toLocaleDateString(intlLocale, {
              year: 'numeric',
              month: 'short',
              day: 'numeric'
            })
      ]
        .filter((part): part is string => part !== undefined)
        .join(' \u00b7 ')
    : t('overhedge.claudePanels.memory.missing', 'Not created yet')
  return (
    <li className="space-y-1.5 py-2.5">
      <div className="flex min-w-0 flex-col items-start gap-2 @md:flex-row @md:justify-between">
        <div className="min-w-0 flex-1">
          {file.scope === 'auto' ? null : (
            <div className="text-xs text-muted-foreground">{scopeLabel(t, file.scope)}</div>
          )}
          {/* An auto memory note's folder is shown above it, so the note shows its name. */}
          <div className="font-mono text-xs break-all select-text" title={file.path}>
            {file.scope === 'auto' ? (file.path.split(/[\\/]/u).at(-1) ?? file.path) : file.path}
          </div>
          <div className="text-xs text-muted-foreground">{facts}</div>
        </div>
        {file.exists && onOpen ? (
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => onOpen(file.path)}
          >
            <FileText />
            {t('overhedge.claudePanels.memory.open', 'Open in editor')}
          </Button>
        ) : null}
      </div>
      {file.preview ? (
        <details className="group rounded-md border border-border bg-muted/30">
          <summary className="cursor-pointer px-2 py-1 text-xs text-muted-foreground select-none">
            {t('overhedge.claudePanels.memory.preview', 'Preview')}
          </summary>
          <pre className="scrollbar-sleek max-h-64 overflow-y-auto px-2 pb-2 font-mono text-xs break-words whitespace-pre-wrap select-text">
            {file.preview}
            {file.previewTruncated ? '\n\u2026' : ''}
          </pre>
        </details>
      ) : null}
    </li>
  )
}

export function OverhedgeClaudeMemoryBody({
  memory,
  onOpen
}: {
  memory: OverhedgeClaudeMemory
  onOpen?: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const open = onOpen ? { onOpen } : {}
  return (
    <div className="@container space-y-4">
      <section className="space-y-1">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t(
            'overhedge.claudePanels.memory.files',
            'CLAUDE.md files, in the order Claude reads them'
          )}
        </h3>
        <ul className="divide-y divide-border">
          {memory.files.map((file) => (
            <MemoryFileRow key={file.path} file={file} {...open} />
          ))}
        </ul>
      </section>
      <section className="space-y-1">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('overhedge.claudePanels.memory.auto', 'Auto memory')}
        </h3>
        {memory.autoMemory ? (
          <>
            <div className="font-mono text-xs break-all text-muted-foreground select-text">
              {memory.autoMemory.dir}
            </div>
            {memory.autoMemory.files.length > 0 ? (
              <ul className="divide-y divide-border">
                {memory.autoMemory.files.map((file) => (
                  <MemoryFileRow key={file.path} file={file} {...open} />
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t(
                  'overhedge.claudePanels.memory.autoEmpty',
                  'Claude has saved no notes here yet.'
                )}
              </p>
            )}
            {memory.autoMemory.more ? (
              <p className="text-xs text-muted-foreground">
                {t('overhedge.claudePanels.memory.autoMore', 'and {{value0}} more', {
                  value0: memory.autoMemory.more
                })}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t(
              'overhedge.claudePanels.memory.autoUnknown',
              'Shown once Claude is running in this chat (it reports where its notes are).'
            )}
          </p>
        )}
      </section>
      <p className="text-xs text-muted-foreground">
        {t(
          'overhedge.claudePanels.memory.howToEdit',
          'Edit a file in the editor, or ask Claude to update it. Claude reads the changes in its next session or after /clear.'
        )}
      </p>
    </div>
  )
}

export function OverhedgeClaudeMemoryView({
  view,
  onOpen
}: {
  view: ClaudePanelRead<OverhedgeClaudeMemory>
  onOpen?: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (view.kind === 'answer') {
    return <OverhedgeClaudeMemoryBody memory={view.value} {...(onOpen ? { onOpen } : {})} />
  }
  const text =
    view.kind === 'loading'
      ? t('overhedge.claudePanels.memory.loading', 'Reading the memory files...')
      : view.kind === 'unsupported'
        ? t(
            'overhedge.claudePanels.memory.unsupported',
            'The computer this chat runs on has an Orca without this panel. Send /memory again to send it there instead.'
          )
        : t(
            'overhedge.claudePanels.memory.unreachable',
            "Couldn't read the memory files: {{value0}}",
            {
              value0: view.error
            }
          )
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>
}
