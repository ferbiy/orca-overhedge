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
        <StatusPanel key={open.nonce} request={open.request} />
      </DialogContent>
    </Dialog>
  )
}
