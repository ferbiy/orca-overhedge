// Overhedge: the "Send to chat…" dialog: pick an open chat, write, send as agent mail. See
// OVERHEDGE.md, "Send to chat".
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { crewPartyStatus } from '../../orchestration-crew/crew-party-status'
import { useOpenChatSnapshotFor } from '../../native-chat/open-chat-mentions/use-open-chat-mentions'
import type { SendToChatKind } from '../../../../../shared/chat-mentions/send-to-chat-contract'
import {
  SEND_TO_CHAT_KIND_OPTIONS,
  describeSendToChatSenderProblem,
  filterSendToChatGroups,
  findSendToChatRow,
  sendToChatComposeState,
  sendToChatGroups,
  sendToChatSenderLabel,
  sendToChatKindLabel,
  sendToChatSenderProblem,
  type SendToChatRow
} from './send-to-chat-view-model'
import { sendToChat, sendToChatToast } from './send-to-chat-send'
import { useSendToChatAccounts } from './use-send-to-chat-accounts'
import {
  closeSendToChat,
  keptSendToChatDraft,
  keepSendToChatDraft,
  localSendToChatCall,
  type SendToChatOpen
} from './send-to-chat-store'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'

function newRequestId(): string {
  return createNonSecureContextUuid()
}

function RecipientRow({ row }: { row: SendToChatRow }): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <AgentTypeIcon agentType={row.agent} size={14} className="size-3.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className={cn('truncate text-sm', !row.named && 'text-muted-foreground')}>
          {row.name}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {row.disabledReason ?? row.secondary}
        </div>
      </div>
      <StatusIndicator
        status={crewPartyStatus({ dot: undefined, status: row.state, taskFailed: false })}
        showTooltip={false}
      />
    </div>
  )
}

export function OverhedgeSendToChatDialog({ open }: { open: SendToChatOpen }): React.JSX.Element {
  const t = useTranslate()
  const { sender } = open
  const senderProblem = sendToChatSenderProblem(sender)
  // Read as from this computer: the sender must run here, so its paired servers are reachable.
  const snapshot = useOpenChatSnapshotFor(null, true)
  const accounts = useSendToChatAccounts(snapshot.listings)
  const groups = useMemo(
    () => sendToChatGroups(snapshot.listings, sender, accounts),
    [snapshot, sender, accounts]
  )
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | undefined>(open.preselectAddress)
  const [step, setStep] = useState<'pick' | 'compose'>(open.preselectAddress ? 'compose' : 'pick')
  const [message, setMessage] = useState(keptSendToChatDraft)
  const [kind, setKind] = useState<SendToChatKind>('message')
  const [includeLink, setIncludeLink] = useState(false)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const requestId = useRef(newRequestId())
  const recipient = findSendToChatRow(groups, picked)
  const shown = useMemo(() => filterSendToChatGroups(groups, query), [groups, query])
  const compose = sendToChatComposeState({ message, recipient, senderProblem, sending })

  useEffect(() => keepSendToChatDraft(message), [message])
  // Any change makes it a new send; a retry of the same one keeps its id.
  useEffect(() => {
    requestId.current = newRequestId()
  }, [message, picked, kind, includeLink])

  const send = async (): Promise<void> => {
    if (!compose.canSend || !recipient || !sender) {
      return
    }
    setSending(true)
    setNotice(null)
    const outcome = await sendToChat(localSendToChatCall, {
      from: sender.sessionId,
      fromLabel: sendToChatSenderLabel(snapshot.listings, sender),
      recipient,
      kind,
      message,
      includeLink,
      requestId: requestId.current
    })
    setSending(false)
    const words = sendToChatToast(outcome, recipient)
    const options = words.description ? { description: words.description } : undefined
    if (words.tone === 'success') {
      toast.success(words.title, options)
    } else if (words.tone === 'error') {
      toast.error(words.title, options)
    } else {
      toast.info(words.title, options)
    }
    if (outcome.keepDraft) {
      setNotice(words.description ?? words.title)
      return
    }
    keepSendToChatDraft('')
    closeSendToChat()
  }

  const title = t('overhedge.sendToChat.title', 'Send to chat')
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) {
          closeSendToChat()
        }
      }}
    >
      <DialogContent
        size="flush"
        className="sm:max-w-[560px]"
        showCloseButton={false}
        busy={sending}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">
          {t(
            'overhedge.sendToChat.description',
            'Pick an open chat and send it a message from this chat, as agent mail it can reply to.'
          )}
        </DialogDescription>
        {senderProblem ? (
          <div className="border-b border-border px-3 py-2 text-xs text-muted-foreground">
            {describeSendToChatSenderProblem(senderProblem)}
          </div>
        ) : null}
        {step === 'pick' ? (
          <Command shouldFilter={false}>
            <CommandInput
              value={query}
              onValueChange={setQuery}
              placeholder={t('overhedge.sendToChat.search', 'Send to chat…')}
              autoFocus
            />
            <CommandList className="max-h-[360px]">
              <CommandEmpty>
                {snapshot.statuses.some((status) => status.state === 'loading')
                  ? t('overhedge.sendToChat.loading', 'Reading open chats…')
                  : t('overhedge.sendToChat.empty', 'No open chat matches.')}
              </CommandEmpty>
              {shown.map((group) => (
                <CommandGroup key={group.hostId} heading={group.hostLabel}>
                  {group.rows.map((row) => (
                    <CommandItem
                      key={row.key}
                      value={row.key}
                      disabled={row.disabledReason !== undefined}
                      onSelect={() => {
                        setPicked(row.address)
                        setStep('compose')
                      }}
                    >
                      <RecipientRow row={row} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
            {snapshot.statuses
              .filter((status) => status.state !== 'loading' || shown.length > 0)
              .map((status) => (
                <div key={status.hostId} className="px-3 py-1 text-2xs text-muted-foreground">
                  {status.state === 'unreachable'
                    ? t('overhedge.sendToChat.unreachable', "{{value0}} can't be reached now", {
                        value0: status.label
                      })
                    : status.state === 'legacy'
                      ? t(
                          'overhedge.sendToChat.legacy',
                          '{{value0}} runs an older Orca: its chats show their titles',
                          { value0: status.label }
                        )
                      : t('overhedge.sendToChat.loadingHost', 'Reading chats on paired servers…')}
                </div>
              ))}
          </Command>
        ) : (
          <form
            className="flex flex-col gap-3 p-4"
            onSubmit={(event) => {
              event.preventDefault()
              void send()
            }}
          >
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">
                {t('overhedge.sendToChat.to', 'To')}
              </span>
              {recipient ? (
                <RecipientRow row={recipient} />
              ) : (
                <span className="flex-1 text-sm text-muted-foreground">
                  {t('overhedge.sendToChat.noRecipient', 'That chat is not open now.')}
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  setStep('pick')
                  setNotice(null)
                }}
              >
                {t('overhedge.sendToChat.change', 'Change')}
              </Button>
            </div>
            <ToggleGroup
              type="single"
              variant="segmented-pill"
              size="sm"
              value={kind}
              onValueChange={(value) => {
                const option = SEND_TO_CHAT_KIND_OPTIONS.find((entry) => entry === value)
                if (option) {
                  setKind(option)
                }
              }}
              aria-label={t('overhedge.sendToChat.kind', 'Kind')}
            >
              {SEND_TO_CHAT_KIND_OPTIONS.map((option) => (
                <ToggleGroupItem key={option} value={option}>
                  {sendToChatKindLabel(option)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <Textarea
              autoFocus
              value={message}
              rows={6}
              aria-invalid={compose.overLimit || undefined}
              placeholder={t('overhedge.sendToChat.placeholder', 'Write your message…')}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  void send()
                }
              }}
            />
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={includeLink}
                  onCheckedChange={(value) => setIncludeLink(value === true)}
                />
                {t('overhedge.sendToChat.includeLink', 'Include a link to this chat')}
              </label>
              <span className={cn(compose.overLimit && 'text-destructive')}>{compose.counter}</span>
            </div>
            {notice || (message.length > 0 && compose.reason) ? (
              <div className="text-xs text-muted-foreground" role="status">
                {notice ?? compose.reason}
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={closeSendToChat}>
                {t('overhedge.sendToChat.cancel', 'Cancel')}
              </Button>
              <Button type="submit" size="sm" disabled={!compose.canSend} title={compose.reason}>
                <Send />
                {sending
                  ? t('overhedge.sendToChat.sending', 'Sending…')
                  : t('overhedge.sendToChat.send', 'Send')}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
