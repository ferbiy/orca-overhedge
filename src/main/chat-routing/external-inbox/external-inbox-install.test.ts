import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EXTERNAL_INBOX_DB_FILE } from './external-inbox-db'

const userData = { dir: '' }

vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => userData.dir })
}))

const { installExternalInbox } = await import('./external-inbox-install')

const owner = { ensureStructuredAgentSessionHost: async () => {} }

afterEach(() => {
  vi.useRealTimers()
  if (userData.dir) {
    rmSync(userData.dir, { recursive: true, force: true })
  }
  userData.dir = ''
})

describe('installExternalInbox', () => {
  it('leaves no timer when there is no inbox file to reopen', () => {
    userData.dir = mkdtempSync(join(tmpdir(), 'oh-inbox-'))
    vi.useFakeTimers()
    installExternalInbox(owner)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('schedules the reopen of an existing inbox, and dispose cancels it', () => {
    userData.dir = mkdtempSync(join(tmpdir(), 'oh-inbox-'))
    writeFileSync(join(userData.dir, EXTERNAL_INBOX_DB_FILE), '')
    vi.useFakeTimers()
    const installed = installExternalInbox(owner)
    expect(vi.getTimerCount()).toBe(1)
    installed.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})
