// Overhedge: "Send to chat…": the header button, the dialog's list (grouped by host, a disabled
// row, each Claude chat's account), the message step with its counter, and each receipt toast.
// Synthetic chats and accounts only.
import { useEffect } from 'react'
import { toast } from 'sonner'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { Toaster } from '@/components/ui/sonner'
import type { OpenChatRow } from '../../../../../shared/chat-mentions/open-chat-contracts'
import { showOpenChatsForFixture } from '../../native-chat/open-chat-mentions/use-open-chat-mentions'
import { resetClaudeChatAccountClientForTests } from '../chat-account/claude-chat-account-client'
import { OverhedgeSendToChatDialog } from './OverhedgeSendToChatDialog'
import { SendToChatHeaderButton } from './SendToChatHeaderButton'
import { keepSendToChatDraft, resetSendToChatStoreForTests } from './send-to-chat-store'
import { sendToChatToast, type SendToChatOutcome } from './send-to-chat-send'
import {
  nextFrames,
  stubOverhedgeRuntime,
  typeInto,
  waitForElement
} from '../fixture-support/overhedge-fixture-runtime'

const SELF = '11111111-2222-4333-8444-555555555555'
const WORK = {
  id: 'aaaa1111-0000-4000-8000-000000000001',
  label: 'work@example.com',
  shortId: 'aaaa1111'
}
const TEAM = {
  id: 'bbbb2222-0000-4000-8000-000000000002',
  label: 'team@example.com',
  shortId: 'bbbb2222'
}

const row = (address: string, extra: Partial<OpenChatRow>): OpenChatRow => ({
  address,
  kind: 'chat',
  agent: 'claude',
  state: 'done',
  workspace: 'orca-overhedge',
  title: null,
  updatedAt: 1,
  ...extra
})

function seed(): void {
  resetSendToChatStoreForTests(true)
  resetClaudeChatAccountClientForTests()
  keepSendToChatDraft('')
  stubOverhedgeRuntime({
    'accounts.claudeChatAccounts': () => ({
      accounts: [WORK, TEAM],
      chats: [
        { chatId: 'sess-reviewer', accountId: WORK.id, source: 'pin' },
        { chatId: 'sess-docs', accountId: TEAM.id, source: 'global' },
        { chatId: 'sess-untitled', accountId: null, source: 'global' }
      ],
      canChange: true
    })
  })
  showOpenChatsForFixture({
    listings: [
      {
        hostId: 'local',
        sameHost: true,
        hostLabel: 'this Mac',
        chats: [
          row(`orca_session_id:${SELF}`, { userName: 'maestro-api', chatSessionId: SELF }),
          row('orca_session_id:22222222-0000-4000-8000-000000000001', {
            userName: 'reviewer',
            chatSessionId: 'sess-reviewer',
            state: 'working'
          }),
          row('orca_session_id:22222222-0000-4000-8000-000000000002', {
            userName: 'docs writer with a rather long chat name',
            workspace: 'overhedge-docs-and-decisions',
            chatSessionId: 'sess-docs'
          }),
          row('term_paper1', { kind: 'terminal', userName: 'paper', workspace: 'notes' }),
          row('orca_session_id:22222222-0000-4000-8000-000000000003', {
            agent: 'codex',
            userName: 'review bot'
          }),
          row('orca_session_id:22222222-0000-4000-8000-000000000004', {
            title: 'Investigate flaky test',
            chatSessionId: 'sess-untitled',
            state: 'blocked'
          })
        ]
      },
      {
        hostId: 'runtime:env-ide',
        environmentId: 'env-ide',
        label: 'orca-ide',
        selector: 'orca-ide',
        sameHost: false,
        hostLabel: 'orca-ide',
        chats: [
          row('orca_session_id:33333333-0000-4000-8000-000000000001', {
            userName: 'builder',
            workspace: 'arbitrager'
          }),
          row('orca_session_id:33333333-0000-4000-8000-000000000002', {
            title: 'Nightly checks',
            workspace: 'arbitrager'
          })
        ]
      },
      {
        hostId: 'runtime:env-old',
        environmentId: 'env-old',
        label: 'old-box',
        sameHost: false,
        hostLabel: 'old-box',
        chats: [
          row('orca_session_id:44444444-0000-4000-8000-000000000001', {
            title: 'Legacy chat',
            workspace: 'old'
          })
        ]
      }
    ],
    statuses: [{ hostId: 'runtime:env-x', label: 'staging', state: 'unreachable' }]
  })
}

const sender = { sessionId: SELF, environmentId: null }

/** The header button beside the other pane-title controls. */
export const headerButton = defineFixture({
  width: 320,
  setup: () => resetSendToChatStoreForTests(true),
  render: () => (
    <div
      data-active-pane=""
      className="pane-title-bar flex h-7 items-center justify-end gap-1 rounded-md border border-border bg-background px-2"
    >
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">maestro-api</span>
      <SendToChatHeaderButton sessionId={SELF} />
    </div>
  )
})

const settleAccounts = async (): Promise<void> => {
  // The account read, then the names read (it gives up after 3 s on the fixture bridge).
  await new Promise((resolve) => setTimeout(resolve, 3300))
  await nextFrames()
}

/** The list: this Mac first, a disabled row with its reason, accounts on Claude rows. */
export const pickList = defineFixture({
  width: 640,
  setup: seed,
  render: () => <OverhedgeSendToChatDialog open={{ sender }} />,
  interact: async (frame) => {
    await waitForElement(frame.ownerDocument, '[cmdk-input]')
    await settleAccounts()
  }
})

/** Filtered by typing an account name. */
export const pickFiltered = defineFixture({
  width: 640,
  setup: seed,
  render: () => <OverhedgeSendToChatDialog open={{ sender }} />,
  interact: async (frame) => {
    const input = await waitForElement<HTMLInputElement>(frame.ownerDocument, '[cmdk-input]')
    await settleAccounts()
    await typeInto(input, 'team')
  }
})

/** Opened with nothing to send from (no active chat). */
export const noChat = defineFixture({
  width: 640,
  setup: seed,
  render: () => <OverhedgeSendToChatDialog open={{ sender: null }} />,
  interact: async (frame) => {
    await waitForElement(frame.ownerDocument, '[cmdk-input]')
    await settleAccounts()
  }
})

/** The message step: recipient, kind, message box and counter. */
export const compose = defineFixture({
  width: 640,
  setup: seed,
  render: () => (
    <OverhedgeSendToChatDialog
      open={{ sender, preselectAddress: 'orca_session_id:22222222-0000-4000-8000-000000000001' }}
    />
  ),
  interact: async (frame) => {
    const box = await waitForElement<HTMLTextAreaElement>(frame.ownerDocument, 'textarea')
    await settleAccounts()
    await typeInto(box, 'Can you re-run the API tests on your branch and tell me what fails?')
  }
})

/** Over the 4000-character limit: the counter turns red and Send is off. */
export const composeOverLimit = defineFixture({
  width: 640,
  setup: seed,
  render: () => (
    <OverhedgeSendToChatDialog
      open={{ sender, preselectAddress: 'orca_session_id:22222222-0000-4000-8000-000000000002' }}
    />
  ),
  interact: async (frame) => {
    const box = await waitForElement<HTMLTextAreaElement>(frame.ownerDocument, 'textarea')
    await typeInto(box, 'x'.repeat(4012))
  }
})

const RECIPIENT = { name: 'reviewer', hostLabel: 'this Mac' }
const OUTCOMES: SendToChatOutcome[] = [
  { delivery: { state: 'delivered' }, keepDraft: false },
  { delivery: { state: 'queued' }, keepDraft: false },
  {
    delivery: {
      state: 'held',
      reason: 'It is waiting on your answer to a question; it reads the message after that.'
    },
    keepDraft: false
  },
  {
    delivery: { state: 'refused', reason: 'That chat closed before the message reached it.' },
    keepDraft: true
  },
  { delivery: { state: 'unknown', reason: 'The host did not answer in time.' }, keepDraft: true }
]

function Receipts(): React.JSX.Element {
  useEffect(() => {
    for (const outcome of OUTCOMES) {
      const words = sendToChatToast(outcome, RECIPIENT)
      const options = {
        duration: Number.POSITIVE_INFINITY,
        ...(words.description ? { description: words.description } : {})
      }
      if (words.tone === 'success') {
        toast.success(words.title, options)
      } else if (words.tone === 'error') {
        toast.error(words.title, options)
      } else {
        toast.info(words.title, options)
      }
    }
    return () => {
      toast.dismiss()
    }
  }, [])
  return (
    <>
      <div className="h-[560px]" />
      <Toaster
        position="top-left"
        expand
        visibleToasts={5}
        toastOptions={{ className: 'font-sans text-sm' }}
      />
    </>
  )
}

/** Every receipt toast: delivered, queued, held, refused, unknown. */
export const receipts = defineFixture({
  width: 480,
  render: () => <Receipts />,
  interact: async () => {
    await new Promise((resolve) => setTimeout(resolve, 600))
  }
})
