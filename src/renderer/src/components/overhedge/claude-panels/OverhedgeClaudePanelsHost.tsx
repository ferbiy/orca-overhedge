// Overhedge: the dialog Orca's Claude Code panels open in (Option B). Mounted once in App.tsx; a
// Claude chat opens a panel with `openOverhedgeClaudePanel` (its composer does, for `/status`).
import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import {
  closeOverhedgeClaudePanel,
  useOverhedgeClaudePanelRequest,
  type OverhedgeClaudePanelRequest
} from './claude-panels-open'
import { callClaudeStatus, type ClaudeStatusView } from './claude-status-client'
import { OverhedgeClaudeStatusView } from './OverhedgeClaudeStatusView'
import { OverhedgeClaudeHelpView } from './OverhedgeClaudeHelpView'
import { OverhedgeClaudeMemoryView } from './OverhedgeClaudeMemoryView'
import { OverhedgeClaudeHooksView } from './OverhedgeClaudeHooksView'
import {
  OVERHEDGE_CLAUDE_HOOKS_METHOD,
  type OverhedgeClaudeHooks
} from '../../../../../shared/rpc-contract/overhedge-claude-hooks-params'
import { readClaudePanel, type ClaudePanelRead } from './claude-panel-read'
import {
  OVERHEDGE_CLAUDE_MEMORY_METHOD,
  type OverhedgeClaudeMemory
} from '../../../../../shared/rpc-contract/overhedge-claude-memory-params'

function StatusPanel({ request }: { request: OverhedgeClaudePanelRequest }): React.JSX.Element {
  const t = useTranslate()
  const [view, setView] = useState<ClaudeStatusView>({ kind: 'loading' })
  useEffect(() => {
    let current = true
    void callClaudeStatus(request.target, request.sessionId).then((next) => {
      if (current) {
        setView(next)
      }
    })
    return () => {
      current = false
    }
  }, [request])
  const openMcp = request.openMcp
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('overhedge.claudePanels.status.title', 'Status')}</DialogTitle>
        <DialogDescription>
          {t(
            'overhedge.claudePanels.status.description',
            "What Claude Code's /status shows for this chat."
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="scrollbar-sleek max-h-[70vh] min-w-0 overflow-y-auto">
        <OverhedgeClaudeStatusView
          view={view}
          {...(openMcp
            ? {
                openMcp: () => {
                  closeOverhedgeClaudePanel()
                  openMcp()
                }
              }
            : {})}
        />
      </div>
    </>
  )
}

function HelpPanel({ request }: { request: OverhedgeClaudePanelRequest }): React.JSX.Element {
  const t = useTranslate()
  const insert = request.insert
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('overhedge.claudePanels.help.title', 'Commands')}</DialogTitle>
        <DialogDescription>
          {t(
            'overhedge.claudePanels.help.description',
            'Everything this chat can run after /, and where the terminal-only ones live in Orca.'
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="scrollbar-sleek max-h-[70vh] min-w-0 overflow-y-auto p-0.5">
        <OverhedgeClaudeHelpView
          commands={request.commands}
          {...(insert
            ? {
                onPick: (text: string) => {
                  closeOverhedgeClaudePanel()
                  insert(text)
                }
              }
            : {})}
        />
      </div>
    </>
  )
}

/** One read of a panel's RPC for this open request. */
function usePanelRead<T>(method: string, request: OverhedgeClaudePanelRequest): ClaudePanelRead<T> {
  const [view, setView] = useState<ClaudePanelRead<T>>({ kind: 'loading' })
  useEffect(() => {
    let current = true
    void readClaudePanel<T>(method, request.target, request.sessionId).then((next) => {
      if (current) {
        setView(next)
      }
    })
    return () => {
      current = false
    }
  }, [method, request])
  return view
}

/** Opening a file closes the panel first, so the editor gets the focus. */
function fileOpener(
  request: OverhedgeClaudePanelRequest,
  cwd: string | undefined
): { onOpen: (path: string) => void } | Record<string, never> {
  const openFile = request.openFile
  return openFile
    ? {
        onOpen: (path: string) => {
          closeOverhedgeClaudePanel()
          openFile(path, cwd)
        }
      }
    : {}
}

function MemoryPanel({ request }: { request: OverhedgeClaudePanelRequest }): React.JSX.Element {
  const t = useTranslate()
  const view = usePanelRead<OverhedgeClaudeMemory>(OVERHEDGE_CLAUDE_MEMORY_METHOD, request)
  const cwd = view.kind === 'answer' ? view.value.cwd : undefined
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('overhedge.claudePanels.memory.title', 'Memory')}</DialogTitle>
        <DialogDescription>
          {t(
            'overhedge.claudePanels.memory.description',
            'The instructions Claude Code loads for this chat, as its /memory lists them.'
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="scrollbar-sleek max-h-[70vh] min-w-0 overflow-y-auto">
        <OverhedgeClaudeMemoryView view={view} {...fileOpener(request, cwd)} />
      </div>
    </>
  )
}

function HooksPanel({ request }: { request: OverhedgeClaudePanelRequest }): React.JSX.Element {
  const t = useTranslate()
  const view = usePanelRead<OverhedgeClaudeHooks>(OVERHEDGE_CLAUDE_HOOKS_METHOD, request)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('overhedge.claudePanels.hooks.title', 'Hooks')}</DialogTitle>
        <DialogDescription>
          {t(
            'overhedge.claudePanels.hooks.description',
            'The hooks Claude Code runs for this chat, as its /hooks lists them.'
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="scrollbar-sleek max-h-[70vh] min-w-0 overflow-y-auto">
        <OverhedgeClaudeHooksView view={view} {...fileOpener(request, undefined)} />
      </div>
    </>
  )
}

export function OverhedgeClaudePanelsHost(): React.JSX.Element | null {
  const open = useOverhedgeClaudePanelRequest()
  if (!open) {
    return null
  }
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) {
          closeOverhedgeClaudePanel()
        }
      }}
    >
      <DialogContent className="sm:max-w-xl">
        {open.request.panel === 'help' ? (
          <HelpPanel key={open.nonce} request={open.request} />
        ) : open.request.panel === 'memory' ? (
          <MemoryPanel key={open.nonce} request={open.request} />
        ) : open.request.panel === 'hooks' ? (
          <HooksPanel key={open.nonce} request={open.request} />
        ) : (
          <StatusPanel key={open.nonce} request={open.request} />
        )}
      </DialogContent>
    </Dialog>
  )
}
