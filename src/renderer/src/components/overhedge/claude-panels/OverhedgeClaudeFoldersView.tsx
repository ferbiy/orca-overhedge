// Overhedge: the `/add-dir` panel's body: the folders Claude may read and edit in this chat
// besides its own, the ones added here (with Remove) and the ones set at launch, and a field to
// add a folder by its full path on the chat's computer. See OVERHEDGE.md, "Claude Code panels".
import { useState } from 'react'
import { FolderPlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { OverhedgeClaudeFolders } from '../../../../../shared/rpc-contract/overhedge-claude-folders-params'
import type { ClaudePanelRead } from './claude-panel-read'

export function OverhedgeClaudeFoldersBody({
  folders,
  busy = false,
  initialPath = '',
  onAdd,
  onRemove
}: {
  folders: OverhedgeClaudeFolders
  busy?: boolean
  initialPath?: string
  onAdd?: (path: string) => void
  onRemove?: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [path, setPath] = useState(initialPath)
  const submit = (): void => {
    if (path.trim() && onAdd) {
      onAdd(path.trim())
    }
  }
  return (
    <div className="@container space-y-4">
      {folders.cwd ? (
        <div className="space-y-0.5">
          <div className="text-xs text-muted-foreground">
            {t('overhedge.claudePanels.folders.cwd', "This chat's folder")}
          </div>
          <div className="font-mono text-xs break-all select-text">{folders.cwd}</div>
        </div>
      ) : null}
      <section className="space-y-1">
        <h3 className="text-xs font-medium text-muted-foreground">
          {t('overhedge.claudePanels.folders.added', 'Added to this chat')}
        </h3>
        {folders.added.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('overhedge.claudePanels.folders.none', 'No folders yet.')}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {folders.added.map((folder) => (
              <li key={folder} className="flex min-w-0 items-center justify-between gap-2 py-1.5">
                <span className="min-w-0 font-mono text-xs break-all select-text">{folder}</span>
                {onRemove ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                    disabled={busy}
                    onClick={() => onRemove(folder)}
                  >
                    <X />
                    {t('overhedge.claudePanels.folders.remove', 'Remove')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {folders.fromLaunch.length > 0 ? (
        <section className="space-y-1">
          <h3 className="text-xs font-medium text-muted-foreground">
            {t('overhedge.claudePanels.folders.fromLaunch', 'Set when Claude started (by Orca)')}
          </h3>
          <ul className="space-y-0.5">
            {folders.fromLaunch.map((folder) => (
              <li key={folder} className="font-mono text-xs break-all text-muted-foreground">
                {folder}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {onAdd ? (
        <form
          className="flex flex-col gap-2 @md:flex-row"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <Input
            value={path}
            onChange={(event) => setPath(event.target.value)}
            placeholder={t('overhedge.claudePanels.folders.placeholder', '/full/path/to/folder')}
            aria-label={t('overhedge.claudePanels.folders.fieldLabel', 'Folder to add')}
            className="font-mono"
          />
          <Button type="submit" disabled={busy || path.trim() === ''} className="shrink-0">
            <FolderPlus />
            {t('overhedge.claudePanels.folders.add', 'Add folder')}
          </Button>
        </form>
      ) : null}
      {folders.message ? (
        <p
          role="status"
          className={cn('text-sm', folders.refused ? 'text-destructive' : 'text-muted-foreground')}
        >
          {folders.message}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {folders.running
          ? t(
              'overhedge.claudePanels.folders.howRunning',
              'Claude gets a change at once, without restarting. Orca keeps the list for this chat; no Claude settings file is changed.'
            )
          : t(
              'overhedge.claudePanels.folders.howResting',
              'Claude gets these folders when it next starts in this chat. Orca keeps the list; no Claude settings file is changed.'
            )}
      </p>
    </div>
  )
}

export function OverhedgeClaudeFoldersView({
  view,
  ...rest
}: {
  view: ClaudePanelRead<OverhedgeClaudeFolders>
  busy?: boolean
  initialPath?: string
  onAdd?: (path: string) => void
  onRemove?: (path: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (view.kind === 'answer') {
    return <OverhedgeClaudeFoldersBody folders={view.value} {...rest} />
  }
  const text =
    view.kind === 'loading'
      ? t('overhedge.claudePanels.folders.loading', "Reading this chat's folders...")
      : view.kind === 'unsupported'
        ? t(
            'overhedge.claudePanels.folders.unsupported',
            'The computer this chat runs on has an Orca without this panel. Send /add-dir again to send it there instead.'
          )
        : t('overhedge.claudePanels.folders.unreachable', "Couldn't read the folders: {{value0}}", {
            value0: view.error
          })
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>
}
