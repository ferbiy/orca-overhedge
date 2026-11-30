import { describe, expect, it } from 'vitest'
import {
  formatHubRelayAddress,
  isHubRelayAddress,
  parseHubRelayAddress
} from './hub-relay-address'

describe('hub relay address', () => {
  it('round-trips a server, a chat and a deadline', () => {
    const written = formatHubRelayAddress({
      server: 'build-box',
      target: 'orca_session_id:abc-123',
      until: 1_700_000_000_000
    })
    expect(written).toBe('hub-relay:build-box/orca_session_id:abc-123;until=1700000000000')
    expect(isHubRelayAddress(written)).toBe(true)
    expect(parseHubRelayAddress(written)).toEqual({
      ok: true,
      address: { server: 'build-box', target: 'orca_session_id:abc-123', until: 1_700_000_000_000 }
    })
  })

  it('takes a terminal and no deadline', () => {
    expect(parseHubRelayAddress('hub-relay:Build Box/term_9f3c')).toEqual({
      ok: true,
      address: { server: 'Build Box', target: 'term_9f3c' }
    })
  })

  it('refuses a relay of a relay as too many hops', () => {
    expect(parseHubRelayAddress('hub-relay:a/hub-relay:b/term_1')).toMatchObject({
      ok: false,
      code: 'too_many_hops'
    })
  })

  it('refuses anything that is not one chat or terminal on one server', () => {
    for (const bad of [
      'hub-relay:',
      'hub-relay:/term_1',
      'hub-relay:box/',
      'hub-relay:box/bot:docs',
      'hub-relay:box/term_1;ttl=5',
      'orca_session_id:abc'
    ]) {
      expect(parseHubRelayAddress(bad).ok).toBe(false)
    }
    expect(isHubRelayAddress('bot:docs')).toBe(false)
  })
})
