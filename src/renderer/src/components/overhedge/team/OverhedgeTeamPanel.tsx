// Overhedge: the Team panel: a dialog over the team servers this computer holds (Cmd+J "Team
// orchestrators…"). It reads each server's status record, refreshes it while open, and sends
// messages through this computer's Orca. Mounted once in App.tsx. See OVERHEDGE.md, "Team
// orchestrators".
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { OverhedgeTeamServer } from '../../../../../shared/rpc-contract/overhedge-team-params'
import {
  addTeamServer,
  listTeamServers,
  readTeamStatus,
  readTeamThread,
  removeTeamServer,
  sendTeamMessage
} from './team-client'
import {
  closeOverhedgeTeamPanel,
  OPEN_TEAM_EVENT,
  openOverhedgeTeamPanel,
  useOverhedgeTeamPanelRequest,
  type TeamPanelRequest
} from './team-panel-open'
import {
  OverhedgeTeamPanelView,
  type TeamStatusLoad,
  type TeamThreadLoad
} from './OverhedgeTeamPanelView'

const REFRESH_MS = 30_000

function newClientMessageId(): string {
  return createNonSecureContextUuid().replace(/-/g, '')
}

export function OverhedgeTeamAddServerForm(props: {
  text: string
  error: string | null
  busy: boolean
  onText: (text: string) => void
  onSubmit: () => void
  onCancel: (() => void) | null
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        {t(
          'overhedge.team.addHelp',
          'Paste the team access file the team server’s host gave you. It lets this Orca read the status of the project orchestrators shared with you and message them; nothing else.'
        )}
      </p>
      <Textarea
        value={props.text}
        onChange={(event) => props.onText(event.target.value)}
        placeholder={t('overhedge.team.accessFilePlaceholder', 'Paste the file’s text here')}
        variant="code"
        className="min-h-24"
        aria-label={t('overhedge.team.accessFile', 'Team access file')}
      />
      {props.error ? <p className="text-xs text-destructive">{props.error}</p> : null}
      <div className="flex justify-end gap-2">
        {props.onCancel ? (
          <Button variant="ghost" size="sm" onClick={props.onCancel}>
            {t('overhedge.team.cancel', 'Cancel')}
          </Button>
        ) : null}
        <Button size="sm" onClick={props.onSubmit} disabled={!props.text.trim() || props.busy}>
          {t('overhedge.team.addConfirm', 'Add team server')}
        </Button>
      </div>
    </div>
  )
}

function TeamPanelBody({ request }: { request: TeamPanelRequest }): React.JSX.Element {
  const t = useTranslate()
  const [servers, setServers] = useState<OverhedgeTeamServer[] | null>(null)
  const [serverId, setServerId] = useState<string | null>(request.serverId ?? null)
  const [adding, setAdding] = useState(false)
  const [addText, setAddText] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [addBusy, setAddBusy] = useState(false)
  const [load, setLoad] = useState<TeamStatusLoad>({ kind: 'loading' })
  const [now, setNow] = useState(() => Date.now())
  const [routeId, setRouteId] = useState<string | null>(request.routeId ?? null)
  const [thread, setThread] = useState<TeamThreadLoad | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)

  const server = servers?.find((entry) => entry.id === serverId) ?? servers?.[0] ?? null

  useEffect(() => {
    void listTeamServers().then(setServers)
  }, [])

  const refresh = useCallback(async () => {
    if (!server) {
      return
    }
    const answer = await readTeamStatus(server.id)
    setNow(Date.now())
    setLoad(
      answer.ok
        ? { kind: 'ready', status: answer.result }
        : { kind: 'error', message: answer.message }
    )
  }, [server])

  const refreshThread = useCallback(async () => {
    if (!server || !routeId) {
      return
    }
    const answer = await readTeamThread(server.id, routeId)
    setThread(
      answer.ok
        ? { kind: 'ready', thread: answer.result }
        : { kind: 'error', message: answer.message }
    )
  }, [server, routeId])

  useEffect(() => {
    setLoad({ kind: 'loading' })
    void refresh()
    return installWindowVisibilityInterval({ run: () => void refresh(), intervalMs: REFRESH_MS })
  }, [refresh])

  useEffect(() => {
    setThread(routeId ? { kind: 'loading' } : null)
    void refreshThread()
    return installWindowVisibilityInterval({
      run: () => void refreshThread(),
      intervalMs: REFRESH_MS / 2
    })
  }, [refreshThread, routeId])

  const submitAdd = async (): Promise<void> => {
    setAddBusy(true)
    const answer = await addTeamServer(addText.trim())
    setAddBusy(false)
    if (!answer.ok) {
      setAddError(answer.message)
      return
    }
    setServers(await listTeamServers())
    setServerId(answer.server.id)
    setAdding(false)
    setAddText('')
    setAddError(null)
  }

  const send = async (): Promise<void> => {
    if (!server || !routeId || !draft.trim()) {
      return
    }
    setSending(true)
    setSendError(null)
    const answer = await sendTeamMessage(server.id, routeId, draft, newClientMessageId())
    setSending(false)
    if (!answer.ok) {
      setSendError(answer.message)
      return
    }
    if (!answer.result.ok) {
      setSendError(answer.result.message)
      return
    }
    setDraft('')
    void refreshThread()
  }

  if (servers === null) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {t('overhedge.team.loading', 'Reading the team server…')}
      </p>
    )
  }
  if (!server || adding) {
    return (
      <OverhedgeTeamAddServerForm
        text={addText}
        error={addError}
        busy={addBusy}
        onText={setAddText}
        onSubmit={() => void submitAdd()}
        onCancel={server ? () => setAdding(false) : null}
      />
    )
  }
  return (
    <OverhedgeTeamPanelView
      server={server}
      servers={servers}
      onServer={(id) => {
        setServerId(id)
        setRouteId(null)
      }}
      load={load}
      now={now}
      selectedRouteId={routeId}
      onSelect={(next) => {
        setRouteId(next)
        setSendError(null)
      }}
      thread={thread}
      draft={draft}
      onDraft={setDraft}
      onSend={() => void send()}
      sending={sending}
      sendError={sendError}
      onRefresh={() => {
        void refresh()
        void refreshThread()
      }}
      onAddServer={() => setAdding(true)}
      onRemoveServer={() => {
        void removeTeamServer(server.id).then(async () => {
          setServers(await listTeamServers())
          setServerId(null)
          setRouteId(null)
        })
      }}
    />
  )
}

/** Mount once (App.tsx). */
export function OverhedgeTeamPanelHost(): React.JSX.Element | null {
  const t = useTranslate()
  const request = useOverhedgeTeamPanelRequest()
  useEffect(() => {
    const onEvent = (): void => openOverhedgeTeamPanel()
    window.addEventListener(OPEN_TEAM_EVENT, onEvent)
    return () => window.removeEventListener(OPEN_TEAM_EVENT, onEvent)
  }, [])
  if (!request) {
    return null
  }
  return (
    <Dialog open onOpenChange={(open) => (!open ? closeOverhedgeTeamPanel() : undefined)}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t('overhedge.team.title', 'Team orchestrators')}</DialogTitle>
          <DialogDescription>
            {t(
              'overhedge.team.description',
              'Where each project orchestrator on the team server stands. Message one to cover for its owner; it acts on changes only with its owner’s approval.'
            )}
          </DialogDescription>
        </DialogHeader>
        <TeamPanelBody key={request.nonce} request={request} />
      </DialogContent>
    </Dialog>
  )
}
