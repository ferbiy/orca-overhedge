// Overhedge: the composer hook in structured-agent-session-composer.ts, end to end.
import { describe, expect, it, vi } from 'vitest'
import {
  dispatchStructuredAgentSessionComposerCommand,
  type StructuredAgentSessionComposerOptions
} from '../agent-session/view/structured-agent-session-composer'

function controller(
  agent: 'claude' | 'codex'
): StructuredAgentSessionComposerOptions & {
  runConversationCommand: ReturnType<typeof vi.fn>
  setOption: ReturnType<typeof vi.fn>
} {
  return {
    agent,
    snapshot: [],
    invokeAction: vi.fn(async () => true),
    setOption: vi.fn(async () => true),
    conversationCommands: ['clear', 'compact'],
    runConversationCommand: vi.fn(async () => ({ accepted: true, error: null }))
  }
}

describe('Claude CLI spellings in the chat composer', () => {
  it('runs /clear when a name follows it, dropping the name', async () => {
    const claude = controller('claude')
    await expect(
      dispatchStructuredAgentSessionComposerCommand('/clear old work', claude)
    ).resolves.toMatchObject({ handled: true, accepted: true, error: null })
    expect(claude.runConversationCommand).toHaveBeenCalledWith('clear', undefined, undefined)
  })

  it('still refuses /clear <name> for other agents', async () => {
    const codex = controller('codex')
    await expect(
      dispatchStructuredAgentSessionComposerCommand('/clear old work', codex)
    ).resolves.toMatchObject({ handled: true, accepted: false })
    expect(codex.runConversationCommand).not.toHaveBeenCalled()
  })

  it('sends /effort status to Claude instead of setting effort to "status"', async () => {
    const claude = controller('claude')
    await expect(
      dispatchStructuredAgentSessionComposerCommand('/effort status', claude)
    ).resolves.toEqual({ handled: false, accepted: false, error: null })
    expect(claude.setOption).not.toHaveBeenCalled()
  })

  it('still sets an effort level', async () => {
    const claude = controller('claude')
    await dispatchStructuredAgentSessionComposerCommand('/effort high', claude)
    expect(claude.setOption).toHaveBeenCalledWith('effort', 'high')
  })
})
