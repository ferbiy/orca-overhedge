// Overhedge: `orca chat send` outside any Orca chat or terminal (deploy.sh's restart notices, which
// failed on build 60 with no_active_sender_terminal) sends a status with no sender, never as a
// terminal guessed from the working directory.
import { describe, expect, it, vi } from 'vitest'
import { hasOrcaSender, resolveChatSender } from './chat-sender'

const NO_FLAGS: ReadonlyMap<string, string | boolean> = new Map()

describe('who orca chat send sends as', () => {
  it('outside Orca (a script): a status goes with no sender, and no terminal is guessed', async () => {
    const resolve = vi.fn(async () => 'term_guessed')
    expect(hasOrcaSender(NO_FLAGS, { PATH: '/usr/bin' })).toBe(false)
    await expect(resolveChatSender(NO_FLAGS, 'status', { env: {}, resolve })).resolves.toBe(
      undefined
    )
    expect(resolve).not.toHaveBeenCalled()
  })

  it('outside Orca, a question or handoff is refused before anything is sent', async () => {
    const resolve = vi.fn(async () => 'term_guessed')
    for (const type of ['question', 'handoff']) {
      await expect(resolveChatSender(NO_FLAGS, type, { env: {}, resolve })).rejects.toThrow(
        /only --type status can go .*Nothing was sent/
      )
    }
    expect(resolve).not.toHaveBeenCalled()
  })

  it("inside a chat, a terminal or with --from: upstream's caller lookup, as before", async () => {
    const cases: [ReadonlyMap<string, string | boolean>, NodeJS.ProcessEnv][] = [
      [NO_FLAGS, { ORCA_AGENT_SESSION_ID: 'claude_1' }],
      [NO_FLAGS, { ORCA_TERMINAL_HANDLE: 'term_1' }],
      [NO_FLAGS, { ORCA_STRUCTURED_SESSION: '1' }],
      [NO_FLAGS, { ORCA_AGENT_LAUNCH_TOKEN: 'token' }],
      [new Map([['from', 'term_2']]), {}]
    ]
    for (const [flags, env] of cases) {
      const resolve = vi.fn(async () => 'term_own')
      expect(hasOrcaSender(flags, env)).toBe(true)
      await expect(resolveChatSender(flags, 'question', { env, resolve })).resolves.toBe('term_own')
      expect(resolve).toHaveBeenCalledTimes(1)
    }
  })
})
