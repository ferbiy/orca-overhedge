// Overhedge: the chat header's Remote Control button for Claude chats. A status dot on the icon; the
// popover turns Remote Control on or off (the same step as `/rc`), with the session name, the link
// (Copy, Open, QR code) and the account the phone must use. Hidden on hosts whose Orca predates
// `agentSession.remoteControl`. See OVERHEDGE.md, "Remote Control button".
import { useEffect, useId, useState } from 'react'
import { Copy, ExternalLink, RotateCw, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { openSystemHttpLinkReportingOutcome } from '@/lib/browser/navigation/http-link-routing'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { OVERHEDGE_REMOTE_CONTROL_NAME_MAX } from '../../../../../shared/rpc-contract/overhedge-remote-control-params'
import {
  registerRemoteControlButton,
  remoteControlHostKey,
  useRemoteControlOpenRequests,
  useRemoteControlSupported
} from './remote-control-client'
import {
  remoteControlAccount,
  remoteControlDot,
  remoteControlDotClass,
  remoteControlError,
  remoteControlInitialName,
  remoteControlNameEditable,
  remoteControlPhase,
  remoteControlSwitch,
  remoteControlUrl,
  type RemoteControlPhase
} from './remote-control-view-model'
import { useRemoteControl } from './use-remote-control'
import { useRemoteControlQr } from './use-remote-control-qr'

function buttonLabel(t: Translate, phase: RemoteControlPhase): string {
  switch (phase) {
    case 'on':
      return t('overhedge.remoteControl.buttonOn', 'Remote Control: on')
    case 'turning-on':
    case 'no-child-wanted':
      return t('overhedge.remoteControl.buttonTurningOn', 'Remote Control: turning on')
    case 'turning-off':
      return t('overhedge.remoteControl.buttonTurningOff', 'Remote Control: turning off')
    case 'error':
    case 'unreachable':
      return t('overhedge.remoteControl.buttonError', 'Remote Control: needs attention')
    case 'loading':
    case 'off':
    case 'no-child':
      return t('overhedge.remoteControl.buttonOff', 'Remote Control: off')
  }
}

function phaseNote(t: Translate, phase: RemoteControlPhase): string | null {
  switch (phase) {
    case 'loading':
      return t('overhedge.remoteControl.loading', 'Checking Remote Control…')
    case 'off':
      return t(
        'overhedge.remoteControl.offNote',
        'Continue this chat from the Claude app on your phone or claude.ai/code.'
      )
    case 'turning-on':
      return t('overhedge.remoteControl.turningOn', 'Turning Remote Control on…')
    case 'turning-off':
      return t('overhedge.remoteControl.turningOff', 'Turning Remote Control off…')
    case 'no-child':
      return t(
        'overhedge.remoteControl.noChild',
        'Claude is not running in this chat. Send a message to start it, then turn Remote Control on.'
      )
    case 'no-child-wanted':
      return t(
        'overhedge.remoteControl.noChildWanted',
        'Remote Control turns back on when Claude starts in this chat.'
      )
    case 'on':
    case 'error':
    case 'unreachable':
      return null
  }
}

export function OverhedgeRemoteControlButton({
  target,
  chatId,
  chatTitle
}: {
  target: RuntimeClientTarget
  chatId: string
  chatTitle: string | null
}): React.JSX.Element | null {
  const supported = useRemoteControlSupported(remoteControlHostKey(target))
  useEffect(() => (supported ? registerRemoteControlButton(chatId) : undefined), [supported, chatId])
  if (!supported) {
    return null
  }
  return <RemoteControlButton target={target} chatId={chatId} chatTitle={chatTitle} />
}

function RemoteControlButton({
  target,
  chatId,
  chatTitle
}: {
  target: RuntimeClientTarget
  chatId: string
  chatTitle: string | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const remote = useRemoteControl(target, chatId, open)
  const { view } = remote
  // The `⋯` menu's entry opens this popover (a keyboard path to the same control).
  // Requests made before this button mounted are not replayed.
  const openRequests = useRemoteControlOpenRequests(chatId)
  const [seenRequests, setSeenRequests] = useState(openRequests)
  if (openRequests !== seenRequests) {
    setSeenRequests(openRequests)
    if (openRequests > seenRequests) {
      setOpen(true)
    }
  }
  if (view.kind === 'unsupported') {
    return null
  }
  const phase = remoteControlPhase(view)
  const label = buttonLabel(t, phase)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="pane-title"
              size="icon-xs"
              aria-label={label}
              data-overhedge-remote-control=""
              className="relative"
              onClick={(event) => event.stopPropagation()}
            >
              <Smartphone className="size-3" />
              <span
                aria-hidden
                className={cn(
                  'absolute right-0.5 bottom-0.5 size-1.5 rounded-full ring-1 ring-background',
                  remoteControlDotClass(remoteControlDot(view))
                )}
              />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        className="w-72"
        onClick={(event) => event.stopPropagation()}
        // Opened from the `⋯` menu, focus returns to that menu's trigger first; keep the popover.
        onFocusOutside={(event) => event.preventDefault()}
      >
        {open ? (
          <RemoteControlPanel
            remote={remote}
            phase={phase}
            chatTitle={chatTitle}
            onOpenLink={() => setOpen(false)}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

function RemoteControlPanel({
  remote,
  phase,
  chatTitle,
  onOpenLink
}: {
  remote: ReturnType<typeof useRemoteControl>
  phase: RemoteControlPhase
  chatTitle: string | null
  onOpenLink: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const switchId = useId()
  const nameId = useId()
  const { view, busy } = remote
  const control = remoteControlSwitch(view, busy)
  const editable = remoteControlNameEditable(view)
  const initialName = remoteControlInitialName(view, chatTitle)
  // Prefilled once per opening; what the user typed is kept while the state changes under it.
  const [name, setName] = useState<string | null>(null)
  const shownName = name ?? initialName
  const url = remoteControlUrl(view)
  const qr = useRemoteControlQr(url)
  const account = remoteControlAccount(view)
  const error = remoteControlError(view)
  const note = phaseNote(t, phase)
  const retry = (): void => {
    if (view.kind === 'answer' && view.answer.state === 'error') {
      remote.turn(true, shownName)
    } else {
      remote.refresh()
    }
  }
  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={switchId}>
          {t('overhedge.remoteControl.title', 'Remote Control')}
        </Label>
        <Switch
          id={switchId}
          checked={control.checked}
          disabled={control.disabled && !control.pending}
          pending={control.pending ? (control.checked ? 'turning-on' : 'saving') : undefined}
          aria-disabled={control.disabled || undefined}
          onCheckedChange={(next) => {
            if (!control.disabled) {
              remote.turn(next, shownName)
            }
          }}
        />
      </div>
      {note ? <p className="text-muted-foreground">{note}</p> : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor={nameId} variant="settings">
          {t('overhedge.remoteControl.sessionName', 'Session name')}
        </Label>
        <Input
          id={nameId}
          value={shownName}
          maxLength={OVERHEDGE_REMOTE_CONTROL_NAME_MAX}
          disabled={!editable || busy}
          placeholder={t('overhedge.remoteControl.namePlaceholder', "Claude's default name")}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && editable && !busy) {
              remote.turn(true, shownName)
            }
          }}
        />
      </div>
      {phase === 'on' ? (
        url ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1">
              <span className="min-w-0 flex-1 truncate font-mono" title={url}>
                {url}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('overhedge.remoteControl.copyLink', 'Copy link')}
                onClick={() => {
                  window.api.ui.writeClipboardText(url).catch(() => {})
                }}
              >
                <Copy />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('overhedge.remoteControl.openLink', 'Open link')}
                onClick={() => {
                  onOpenLink()
                  void openSystemHttpLinkReportingOutcome(url)
                }}
              >
                <ExternalLink />
              </Button>
            </div>
            {qr ? (
              <img
                src={qr}
                alt={t('overhedge.remoteControl.qrAlt', 'QR code of the Remote Control link')}
                className="mx-auto size-44 rounded-md border border-border"
              />
            ) : null}
          </div>
        ) : (
          <p className="text-muted-foreground">
            {t(
              'overhedge.remoteControl.onNoLink',
              'Remote Control is on. Find this chat in the Claude app or at claude.ai/code.'
            )}
          </p>
        )
      ) : null}
      {account ? (
        <p className="text-muted-foreground">
          {t(
            'overhedge.remoteControl.account',
            'Sign in to the Claude app with the same account: {{value0}}',
            { value0: account }
          )}
        </p>
      ) : null}
      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-destructive">
          <p className="min-w-0 flex-1 break-words">{error}</p>
          <Button type="button" variant="outline" size="xs" disabled={busy} onClick={retry}>
            <RotateCw />
            {t('overhedge.remoteControl.retry', 'Retry')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
