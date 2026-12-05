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

function MemoryPanel({ request }: { request: OverhedgeClaudePanelRequest }): React.JSX.Element {
  const t = useTranslate()
  const [view, setView] = useState<ClaudePanelRead<OverhedgeClaudeMemory>>({ kind: 'loading' })
  useEffect(() => {
    let current = true
    void readClaudePanel<OverhedgeClaudeMemory>(
      OVERHEDGE_CLAUDE_MEMORY_METHOD,
      request.target,
      request.sessionId
    ).then((next) => {
      if (current) {
        setView(next)
      }
    })
    return () => {
      current = false
    }
  }, [request])
  const openFile = request.openFile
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
        <OverhedgeClaudeMemoryView
          view={view}
          {...(openFile
            ? {
                onOpen: (path: string) => {
                  closeOverhedgeClaudePanel()
                  openFile(path, cwd)
                }
              }
            : {})}
        />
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
        ) : (
          <StatusPanel key={open.nonce} request={open.request} />
        )}
      </DialogContent>
    </Dialog>
  )
}
