// Overhedge: `orca chat enqueue-external` and friends: routed, fail closed on an older host, keys
// written owner-only to a new file and never sent. See OVERHEDGE.md, "External inbox".
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HANDLER_GROUPS } from '../dispatch/handler-group-manifest'
import type { HandlerContext } from '../dispatch/dispatch'
import { CLI_BOOLEAN_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { RuntimeClientError } from '../runtime/connection/types'
import { principalKeyHash } from '../../shared/chat-routing/external-inbox-key'
import { EXTERNAL_INBOX_HANDLERS } from './external-inbox-commands'
import { EXTERNAL_INBOX_COMMAND_SPECS } from './external-inbox-specs'

const HANDLER_COMMAND_KEYS = new Set(HANDLER_GROUPS.flatMap((group) => [...group.keys]))

let dir: string | undefined
afterEach(() => {
  vi.restoreAllMocks()
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

function context(
  flags: Record<string, string | true>,
  call: (method: string, params: unknown) => unknown
) {
  const calls: { method: string; params: unknown }[] = []
  const ctx = {
    flags: new Map(Object.entries(flags)),
    json: true,
    cwd: dir!,
    client: {
      call: async (method: string, params: unknown) => {
        calls.push({ method, params })
        return { result: await call(method, params) }
      }
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handlers read only flags, json, cwd and client.call
  return { ctx: ctx as unknown as HandlerContext, calls }
}

describe('orca chat external commands', () => {
  it('routes every spec and parses --carry as a switch', () => {
    for (const spec of EXTERNAL_INBOX_COMMAND_SPECS) {
      expect(HANDLER_COMMAND_KEYS.has(spec.path.join(' ')), spec.path.join(' ')).toBe(true)
      expect(Object.keys(EXTERNAL_INBOX_HANDLERS)).toContain(spec.path.join(' '))
    }
    expect(CLI_BOOLEAN_FLAGS.has('carry')).toBe(true)
  })

  it('fails closed with incompatible_runtime on a host without the inbox', async () => {
    dir = mkdtempSync(join(tmpdir(), 'oh-external-cli-'))
    writeFileSync(join(dir, 'k'), 'oxk_x\n')
    writeFileSync(join(dir, 'r.json'), '{"version":1}')
    const { ctx } = context(
      { 'input-file': join(dir, 'r.json'), 'key-file': join(dir, 'k') },
      () => {
        throw new RuntimeClientError('method_not_found', 'Unknown method')
      }
    )
    await expect(EXTERNAL_INBOX_HANDLERS['chat enqueue-external']!(ctx)).rejects.toMatchObject({
      code: 'incompatible_runtime'
    })
  })

  it('writes a new key owner-only, sends only its hash, and never overwrites a key file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'oh-external-cli-'))
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const keyFile = join(dir, 'inbox.key')
    const { ctx, calls } = context({ principal: 'kit', 'key-file': keyFile }, () => ({ ok: true }))
    await EXTERNAL_INBOX_HANDLERS['chat external-principal add']!(ctx)
    const key = readFileSync(keyFile, 'utf8').trim()
    expect(statSync(keyFile).mode & 0o777).toBe(0o600)
    expect(calls).toEqual([
      {
        method: 'externalInbox.principalAdd',
        params: { principal: 'kit', source: 'slack', key_hash: principalKeyHash(key) }
      }
    ])
    expect(JSON.stringify(calls)).not.toContain(key)
    const again = context({ principal: 'kit', 'key-file': keyFile }, () => ({ ok: true }))
    await expect(
      EXTERNAL_INBOX_HANDLERS['chat external-principal rotate']!(again.ctx)
    ).rejects.toMatchObject({ code: 'invalid_argument' })
    expect(again.calls).toEqual([])
    expect(readFileSync(keyFile, 'utf8').trim()).toBe(key)
  })

  it('turns a refusal into the command error with its code, retryable flag and index', async () => {
    dir = mkdtempSync(join(tmpdir(), 'oh-external-cli-'))
    writeFileSync(join(dir, 'k'), 'oxk_x\n')
    writeFileSync(join(dir, 'r.json'), '{"version":1}')
    const { ctx } = context(
      { 'input-file': join(dir, 'r.json'), 'key-file': join(dir, 'k') },
      () => ({
        status: 'refused',
        code: 'backpressure',
        message: 'Too much. Nothing was accepted.',
        retryable: true
      })
    )
    await expect(EXTERNAL_INBOX_HANDLERS['chat enqueue-external']!(ctx)).rejects.toMatchObject({
      code: 'backpressure',
      data: { retryable: true }
    })
    writeFileSync(join(dir, 'r.json'), 'not json')
    await expect(EXTERNAL_INBOX_HANDLERS['chat enqueue-external']!(ctx)).rejects.toMatchObject({
      code: 'invalid_request'
    })
  })
})
