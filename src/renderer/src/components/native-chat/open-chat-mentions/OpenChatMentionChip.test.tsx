// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const opened = vi.hoisted(() => {
  const workspaces: string[] = []
  const tabs: unknown[] = []
  return { workspaces, tabs }
})
vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorkspace: (id: string) => opened.workspaces.push(id)
}))
vi.mock('@/lib/agent-session/structured-agent-session-tab-activation', () => ({
  activateStructuredAgentSessionTab: (args: unknown) => opened.tabs.push(args)
}))

import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { executionHostIdForStructuredTarget } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { withOverhedgeOpenChatMentions } from './open-chat-mention-markdown'
import { openChatMentionMarkdown } from './open-chat-mention-text'

const SESSION = 'claude_d23d5ddc_ba04_4cbb_9b74_56f1f6d63d47'
const MESSAGE =
  'ask @video about `code` and @src/a.ts\n\n' +
  `[Orca chat "video" (Claude chat in workspace "FUTURE" on this machine): orca_session_id:${SESSION} — ` +
  `message it with orca chat send --to "orca_session_id:${SESSION}" --subject "<topic>" --body "<message>"]`

const extension = withOverhedgeOpenChatMentions({
  remarkPlugins: [],
  sanitizeAttributes: {},
  components: {}
})

function draw(message = MESSAGE): HTMLElement {
  return render(
    <TooltipProvider>
      <CommentMarkdown
        content={openChatMentionMarkdown(message, { kind: 'local' })}
        variant="document"
        extension={extension}
      />
    </TooltipProvider>
  ).container
}

afterEach(() => {
  cleanup()
  useAppStore.setState(useAppStore.getInitialState(), true)
  opened.workspaces.length = 0
  opened.tabs.length = 0
})

describe('open chat mention chip', () => {
  it('draws the mention as a chip and hides the agent hint', () => {
    const container = draw()
    const chip = container.querySelector('[data-overhedge-open-chat-chip]')!
    expect(chip.textContent).toBe('video')
    expect(container.textContent).not.toContain('orca chat send')
    expect(container.textContent).toContain('@src/a.ts')
    expect(container.querySelector('svg')).not.toBeNull()
  })

  it('is not a link while the chat is not open here, and says why', () => {
    const chip = draw().querySelector('[data-overhedge-open-chat-chip]')!
    expect(chip.getAttribute('data-overhedge-open-chat-chip')).toBe('blocked')
    expect(chip.tagName).toBe('SPAN')
    expect(chip.getAttribute('aria-label')).toMatch(
      /^video, Claude chat · FUTURE · this (Mac|computer)\. Not open on this (Mac|computer) now$/
    )
  })

  it('opens the chat tab on its host when it is open', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the chip reads only these tab fields; a full Tab adds nothing here
    useAppStore.setState({
      unifiedTabsByWorktree: {
        w1: [
          {
            id: 'tab-1',
            worktreeId: 'w1',
            groupId: 'g1',
            contentType: 'agent-session',
            entityId: SESSION,
            executionHostId: executionHostIdForStructuredTarget({ kind: 'local' })
          }
        ]
      }
    } as never)
    const chip = draw().querySelector('[data-overhedge-open-chat-chip]')!
    expect(chip.tagName).toBe('BUTTON')
    fireEvent.click(chip)
    expect(opened.workspaces).toEqual(['w1'])
    expect(opened.tabs).toEqual([{ worktreeId: 'w1', tabId: 'tab-1', target: { kind: 'local' } }])
  })

  it('draws a message without open-chat notes unchanged', () => {
    const container = draw('plain @video words')
    expect(container.querySelector('[data-overhedge-open-chat-chip]')).toBeNull()
    expect(container.textContent).toBe('plain @video words')
  })
})
