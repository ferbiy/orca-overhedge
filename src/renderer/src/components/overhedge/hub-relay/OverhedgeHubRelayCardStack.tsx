// Overhedge: the hub relay's own card, pinned above the composer of the paired server's chat that
// asked (as the per-message card was until 1.4.287): "<sender> on <A> wants to message <chat> on
// <B> through this computer", Allow once / Always allow <A> → <B> / Deny. Not upstream's
// per-server prompt, whose Allow would let A's agents message every bot here. See OVERHEDGE.md,
// "Chat send limits and hub relay".
import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatApprovalCard } from '@/components/native-chat/prompts/NativeChatApprovalCard'
import { nativeChatWorkerApprovalParty } from '@/components/native-chat/worker-approvals/NativeChatWorkerApprovals'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { HubRelayCard } from '../../../../../shared/chat-routing/hub-relay-card-contract'
import {
  decideHubRelay,
  useHubRelayCardsForChat,
  type HubRelayDecision
} from './hub-relay-cards-client'

const DECISIONS: readonly string[] = ['once', 'always', 'deny']
const isDecision = (value: string): value is HubRelayDecision => DECISIONS.includes(value)

export function OverhedgeHubRelayCardStack({
  target,
  sessionId
}: {
  target: RuntimeClientTarget
  sessionId: string
}): React.JSX.Element | null {
  const cards = useHubRelayCardsForChat(
    target.kind === 'environment' ? target.environmentId : null,
    nativeChatWorkerApprovalParty({ sessionId })
  )
  const [submitting, setSubmitting] = useState<ReadonlyMap<string, HubRelayDecision>>(new Map())
  if (cards.length === 0) {
    return null
  }
  const decide = (card: HubRelayCard, decision: HubRelayDecision): void => {
    setSubmitting((current) => new Map(current).set(card.messageId, decision))
    void decideHubRelay(card.messageId, decision).finally(() =>
      setSubmitting((current) => {
        const next = new Map(current)
        next.delete(card.messageId)
        return next
      })
    )
  }
  return (
    <div
      className="scrollbar-sleek max-h-[40%] min-h-0 shrink-[4] overflow-y-auto"
      data-overhedge-hub-relay-cards=""
    >
      {cards.map((card) => (
        <div key={card.messageId} data-overhedge-hub-relay-card={card.messageId}>
          <HubRelayCardView
            card={card}
            submitting={submitting.get(card.messageId)}
            onDecide={(decision) => decide(card, decision)}
          />
        </div>
      ))}
    </div>
  )
}

export function HubRelayCardView({
  card,
  submitting,
  onDecide
}: {
  card: HubRelayCard
  submitting: HubRelayDecision | undefined
  onDecide: (decision: HubRelayDecision) => void
}): React.JSX.Element {
  const t = useTranslate()
  const server = card.serverName || t('overhedge.hubRelay.thisServer', 'this server')
  const title = t(
    'overhedge.hubRelay.title',
    '{{from}} on {{server}} wants to message {{target}} on {{targetServer}} through this computer',
    { from: card.from, server, target: card.target, targetServer: card.targetServerName }
  )
  return (
    <NativeChatApprovalCard
      approval={{
        title,
        ...(card.subject ? { detail: card.subject } : {}),
        options: [
          { label: t('overhedge.hubRelay.once', 'Allow once'), send: 'once' },
          {
            label: t('overhedge.hubRelay.always', 'Always allow {{server}} → {{targetServer}}', {
              server,
              targetServer: card.targetServerName
            }),
            send: 'always'
          },
          { label: t('overhedge.hubRelay.deny', 'Deny'), send: 'deny', declines: true }
        ]
      }}
      onChoose={(option) => {
        if (isDecision(option)) {
          onDecide(option)
        }
      }}
      isSubmitting={submitting !== undefined}
      submittingOption={submitting}
      placement="stacked"
      wrapOptions
    />
  )
}
