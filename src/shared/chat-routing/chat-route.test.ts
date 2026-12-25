// Overhedge: `orca chat send --to` parsing, name resolution and route choice.
import { describe, expect, it } from 'vitest'
import type { OpenChatRow } from '../chat-mentions/open-chat-contracts'
import { parseChatAddress, type ChatAddress } from './chat-address'
import type { ChatDirectory } from './chat-directory-contracts'
import { resolveChatAddress } from './chat-route'

const row = (address: string, extra: Partial<OpenChatRow> = {}): OpenChatRow => ({
  address,
  kind: 'chat',
  agent: 'claude',
  state: 'waiting',
  workspace: 'maestro',
  title: null,
  updatedAt: 1,
  ...extra
})

const DIRECTORY: ChatDirectory = {
  hosts: [
    {
      hostId: 'local',
      label: 'mac',
      chats: [
        row('orca_session_id:local-0001', { userName: 'Release Notes', title: 'Release Notes' }),
        row('orca_session_id:local-0002', { title: 'Fix login', workspace: 'auth' }),
        row('term_abc', { kind: 'terminal', userName: 'paper', workspace: 'docs' })
      ]
    },
    {
      hostId: 'runtime:env-1',
      environmentId: 'env-1',
      label: 'orca-ide',
      selector: 'orca-ide',
      chats: [
        row('orca_session_id:remote-0001', { userName: 'MAESTRO', title: 'MAESTRO' }),
        row('orca_session_id:remote-0002', { userName: 'paper', agent: 'codex', workspace: 'w2' })
      ]
    },
    {
      hostId: 'runtime:env-2',
      environmentId: 'env-2',
      label: 'build box',
      selector: 'env-2',
      chats: [],
      unreachable: true
    }
  ]
}

function address(text: string): ChatAddress {
  const parsed = parseChatAddress(text)
  if (!parsed.ok) {
    throw new Error(parsed.message)
  }
  return parsed.address
}

describe('parseChatAddress', () => {
  it('reads names, name@host, session addresses and terminal handles', () => {
    expect(address('maestro')).toEqual({ kind: 'name', name: 'maestro', written: 'maestro' })
    expect(address(' Release Notes@mac ')).toEqual({
      kind: 'name',
      name: 'Release Notes',
      host: 'mac',
      written: 'Release Notes@mac'
    })
    expect(address('orca_session_id:remote-0001@orca-ide')).toEqual({
      kind: 'target',
      target: 'orca_session_id:remote-0001',
      host: 'orca-ide',
      written: 'orca_session_id:remote-0001@orca-ide'
    })
    expect(address('term_abc')).toMatchObject({ kind: 'target', target: 'term_abc' })
    expect(address('@maestro')).toMatchObject({ kind: 'name', name: '@maestro' })
  })

  it('refuses an empty address and malformed ids', () => {
    expect(parseChatAddress('  ').ok).toBe(false)
    expect(parseChatAddress('orca_session_id:x').ok).toBe(false)
    expect(parseChatAddress('term_a b').ok).toBe(false)
  })
})

describe('resolveChatAddress', () => {
  it('matches a user-given name exactly in any case, and routes a server chat with --on', () => {
    const result = resolveChatAddress(DIRECTORY, address('maestro'))
    expect(result).toMatchObject({
      ok: true,
      matchedBy: 'name',
      route: { kind: 'paired', on: 'orca-ide', environmentId: 'env-1' },
      address: 'orca_session_id:remote-0001@orca-ide'
    })
    expect(resolveChatAddress(DIRECTORY, address('maest')).ok).toBe(false)
  })

  it('routes a chat on this host as local mail', () => {
    expect(resolveChatAddress(DIRECTORY, address('release notes'))).toMatchObject({
      ok: true,
      route: { kind: 'local' },
      address: 'orca_session_id:local-0001'
    })
  })

  it('never picks among same-named chats: it answers the candidates with their disambiguators', () => {
    const result = resolveChatAddress(DIRECTORY, address('paper'))
    expect(result.ok).toBe(false)
    if (result.ok) {
      return
    }
    expect(result.code).toBe('ambiguous')
    expect(result.candidates).toEqual([
      { address: 'term_abc', name: 'paper', detail: 'docs · mac (this host) · Claude terminal' },
      {
        address: 'orca_session_id:remote-0002@orca-ide',
        name: 'paper',
        detail: 'w2 · orca-ide · Codex chat'
      }
    ])
  })

  it('narrows a name by @host', () => {
    expect(resolveChatAddress(DIRECTORY, address('paper@orca-ide'))).toMatchObject({
      ok: true,
      chat: { address: 'orca_session_id:remote-0002' }
    })
    expect(resolveChatAddress(DIRECTORY, address('paper@local'))).toMatchObject({
      ok: true,
      chat: { address: 'term_abc' },
      route: { kind: 'local' }
    })
    expect(resolveChatAddress(DIRECTORY, address('paper@runtime:env-1'))).toMatchObject({
      ok: true
    })
  })

  it('falls back to the Orca title only when no chat carries the name', () => {
    expect(resolveChatAddress(DIRECTORY, address('FIX LOGIN'))).toMatchObject({
      ok: true,
      matchedBy: 'title',
      chat: { address: 'orca_session_id:local-0002' }
    })
  })

  it('finds a chat by its address on whichever host lists it', () => {
    expect(resolveChatAddress(DIRECTORY, address('orca_session_id:remote-0002'))).toMatchObject({
      ok: true,
      matchedBy: 'address',
      route: { kind: 'paired', on: 'orca-ide' }
    })
  })

  it('refuses a host this host has not paired (a server cannot reach the Mac)', () => {
    const result = resolveChatAddress(DIRECTORY, address('orca_session_id:remote-0001@macbook'))
    expect(result).toMatchObject({ ok: false, code: 'host_unknown' })
    expect(!result.ok && result.message).toContain('macbook is not reachable from here')
    expect(!result.ok && result.message).toContain('Nothing was sent')
  })

  it('reads a name with an @ in it as a name when the part after it is no host', () => {
    const directory: ChatDirectory = {
      hosts: [{ hostId: 'local', label: 'mac', chats: [row('term_x1', { userName: 'a@b' })] }]
    }
    expect(resolveChatAddress(directory, address('a@b'))).toMatchObject({ ok: true })
    expect(resolveChatAddress(directory, address('c@b'))).toMatchObject({ code: 'host_unknown' })
  })

  it('says a server did not answer instead of claiming the chat is gone', () => {
    expect(
      resolveChatAddress(DIRECTORY, address('orca_session_id:remote-0009@build box'))
    ).toMatchObject({ ok: false, code: 'host_unreachable' })
    const missing = resolveChatAddress(DIRECTORY, address('nobody'))
    expect(missing).toMatchObject({ ok: false, code: 'not_found' })
    expect(!missing.ok && missing.message).toContain('build box did not answer just now')
  })
})
