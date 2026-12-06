// Overhedge: the `/export` panel's body: what the export holds (messages, size, shortened outputs),
// Copy, and Save under a file name in the chat's folder (a new file only), then Open in the editor.
// See OVERHEDGE.md, "Claude Code panels".
import { useState } from 'react'
import { Copy, FileText, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { formatBytes } from '../../../../../shared/text/format-bytes'
import type { OverhedgeClaudeExport } from '../../../../../shared/rpc-contract/overhedge-claude-export-params'
import type { ClaudePanelRead } from './claude-panel-read'

export type ClaudeExportActions = {
  busy?: boolean
  copied?: boolean
  initialName?: string
  onCopy?: (text: string) => void
  onSave?: (fileName: string) => void
  onOpen?: (path: string) => void
}

export function OverhedgeClaudeExportBody({
  result,
  busy = false,
  copied = false,
  initialName,
  onCopy,
  onSave,
  onOpen
}: { result: OverhedgeClaudeExport } & ClaudeExportActions): React.JSX.Element {
  const t = useTranslate()
  const [name, setName] = useState(initialName || result.fileName)
  const empty = result.messages === 0
  const text = result.text
  return (
    <div className="@container space-y-4">
      <div className="space-y-0.5">
        <div className="text-sm">
          {empty
            ? t('overhedge.claudePanels.export.empty', 'This chat has no messages to export yet.')
            : t(
                'overhedge.claudePanels.export.summary',
                '{{value0}} messages, {{value1}} of text',
                { value0: result.messages, value1: formatBytes(result.bytes) }
              )}
        </div>
        {result.shortened > 0 ? (
          <div className="text-xs text-muted-foreground">
            {t(
              'overhedge.claudePanels.export.shortened',
              'Long tool outputs ({{value0}}) are kept as their start and end.',
              { value0: result.shortened }
            )}
          </div>
        ) : null}
        {result.truncated ? (
          <div className="text-xs text-muted-foreground">
            {t(
              'overhedge.claudePanels.export.truncated',
              'The oldest part of this long chat is left out.'
            )}
          </div>
        ) : null}
      </div>
      {result.cwd ? (
        <div className="space-y-0.5">
          <div className="text-xs text-muted-foreground">
            {t('overhedge.claudePanels.export.folder', "Saves in this chat's folder")}
          </div>
          <div className="font-mono text-xs break-all select-text">{result.cwd}</div>
        </div>
      ) : null}
      <form
        className="flex flex-col gap-2 @md:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim() && onSave) {
            onSave(name.trim())
          }
        }}
      >
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label={t('overhedge.claudePanels.export.fieldLabel', 'File name')}
          variant="code"
          disabled={!result.cwd || empty}
        />
        <div className="flex shrink-0 gap-2">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={!text || empty || !onCopy}
            onClick={() => text && onCopy?.(text)}
          >
            <Copy />
            {copied
              ? t('overhedge.claudePanels.export.copied', 'Copied')
              : t('overhedge.claudePanels.export.copy', 'Copy')}
          </Button>
          <Button
            type="submit"
            className="flex-1"
            disabled={busy || !result.cwd || empty || name.trim() === '' || !onSave}
          >
            <Save />
            {t('overhedge.claudePanels.export.save', 'Save')}
          </Button>
        </div>
      </form>
      {result.message ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p
            role="status"
            className={cn(
              'min-w-0 text-sm wrap-anywhere',
              result.refused ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            {result.message}
          </p>
          {result.savedPath && onOpen ? (
            <Button variant="ghost" size="sm" onClick={() => onOpen(result.savedPath ?? '')}>
              <FileText />
              {t('overhedge.claudePanels.export.open', 'Open')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {text !== undefined
          ? t(
              'overhedge.claudePanels.export.how',
              "Plain text: your messages, Claude's replies and tool calls. Save never replaces an existing file."
            )
          : t(
              'overhedge.claudePanels.export.tooLarge',
              'This export is too large to copy; save it as a file instead. Save never replaces an existing file.'
            )}
      </p>
    </div>
  )
}

export function OverhedgeClaudeExportView({
  view,
  ...rest
}: { view: ClaudePanelRead<OverhedgeClaudeExport> } & ClaudeExportActions): React.JSX.Element {
  const t = useTranslate()
  if (view.kind === 'answer') {
    return <OverhedgeClaudeExportBody result={view.value} {...rest} />
  }
  const text =
    view.kind === 'loading'
      ? t('overhedge.claudePanels.export.loading', 'Reading this conversation...')
      : view.kind === 'unsupported'
        ? t(
            'overhedge.claudePanels.export.unsupported',
            'The computer this chat runs on has an Orca without this panel. Send /export again to send it there instead.'
          )
        : t(
            'overhedge.claudePanels.export.unreachable',
            "Couldn't read the conversation: {{value0}}",
            { value0: view.error }
          )
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>
}
