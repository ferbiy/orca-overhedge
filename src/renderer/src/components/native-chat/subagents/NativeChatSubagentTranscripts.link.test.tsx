// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  targetBotLinkItem,
  useBotLinkItemTarget
} from '@/lib/agent-session/open/bot-link-item-target'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { openNativeChatSubagent } from '@/lib/agent-session/navigation/native-chat-open-subagent'
import { NativeChatSubagentSheetLayer } from './NativeChatSubagentSheetLayer'
import { NativeChatSubagentTranscripts } from './NativeChatSubagentTranscripts'

const PANE = 'tab-1:link'
const text = (id: string, agentId?: string): NativeChatMessage => ({
  id,
  role: 'assistant',
  source: 'transcript',
  timestamp: 1,
  ...(agentId ? { agentId } : {}),
  blocks: [{ type: 'text', text: id }]
})

afterEach(() => {
  cleanup()
  act(() => openNativeChatSubagent(PANE, null))
  useBotLinkItemTarget.setState({ target: null, prompt: null })
})

it('opens a linked message in the conversation, not in the subagent sheet over it', async () => {
  const missing = vi.spyOn(toast, 'info')
  const loadEarlier = vi.fn(async () => 'exhausted' as const)
  const messages = [text('asked'), text('sub', 'a1')]
  act(() => openNativeChatSubagent(PANE, 'a1'))
  render(
    <TooltipProvider>
      <div data-native-chat-root>
        <NativeChatSubagentSheetLayer paneKey={PANE} sessionKey="s">
          <NativeChatSubagentTranscripts
            paneKey={PANE}
            find={{ isOpen: false, query: '' }}
            session={{
              messages,
              agent: 'codex',
              sessionId: 's',
              status: 'ready',
              readPhase: 'ready',
              hasMore: true,
              loadingEarlier: false,
              olderHistoryGeneration: 0,
              loadEarlier
            }}
            isWorking={false}
            expandSignal={false}
          />
        </NativeChatSubagentSheetLayer>
      </div>
    </TooltipProvider>
  )
  expect(screen.getByRole('dialog')).toBeTruthy()
  loadEarlier.mockClear()

  await act(async () => targetBotLinkItem('s', 'asked'))

  await waitFor(() => expect(useBotLinkItemTarget.getState().target).toBeNull())
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(missing).not.toHaveBeenCalled()
  expect(loadEarlier).not.toHaveBeenCalled()
})
