import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EXTERNAL_INBOX_DB_FILE } from './external-inbox-db'

const userData = { dir: '' }

vi.mock('#shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => userData.dir })
}))

const { installExternalInbox, resetExternalInboxForTests } =
  await import('./external-inbox-install')

const owner = { parts: { chatHost: { ensureStructuredAgentSessionHost: async () => {} } } }

afterEach(() => {
  vi.useRealTimers()
  resetExternalInboxForTests()
  if (userData.dir) {
    rmSync(userData.dir, { recursive: true, force: true })
  }
  userData.dir = ''
})

describe('installExternalInbox', () => {
  it('leaves no timer behind, with or without an inbox file', () => {
    userData.dir = mkdtempSync(join(tmpdir(), 'oh-inbox-'))
    vi.useFakeTimers()
    installExternalInbox(owner).dispose()
    writeFileSync(join(userData.dir, EXTERNAL_INBOX_DB_FILE), '')
    installExternalInbox(owner).dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})
