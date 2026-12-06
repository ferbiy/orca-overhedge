// Overhedge: Server -> Mac chat mail and the hub relay are hidden since 1.4.291 (see
// src/shared/chat-routing/overhedge-hidden-features.ts): their RPCs are not registered, so the
// desktop dialog and `orca chat send` see method_not_found exactly as against an old build.
import { describe, expect, it } from 'vitest'
import { OPEN_CHAT_METHODS } from '../runtime/rpc/methods/agent-conversations/open-chat-list-method'
import { CHAT_SEND_LIMIT_METHODS } from '../runtime/rpc/methods/agent-conversations/chat-send-limit-method'
import {
  SERVER_CHAT_MAIL_LIST_METHOD,
  SERVER_CHAT_MAIL_SET_METHOD
} from '../../shared/chat-routing/server-chat-mail-contract'
import {
  CHAT_SEND_LIMIT_METHOD,
  HUB_RELAY_COMPUTERS_METHOD
} from '../../shared/chat-routing/chat-send-limit-contract'
import {
  HUB_RELAY_HIDDEN,
  SERVER_CHAT_MAIL_HIDDEN
} from '../../shared/chat-routing/overhedge-hidden-features'
import { overhedgeGrants } from './overhedge-grants'

describe('features hidden since 1.4.291', () => {
  it('registers neither feature', () => {
    expect(SERVER_CHAT_MAIL_HIDDEN).toBe(true)
    expect(HUB_RELAY_HIDDEN).toBe(true)
    const names = [...OPEN_CHAT_METHODS, ...CHAT_SEND_LIMIT_METHODS].map((method) => method.name)
    expect(names).not.toContain(SERVER_CHAT_MAIL_LIST_METHOD)
    expect(names).not.toContain(SERVER_CHAT_MAIL_SET_METHOD)
    expect(names).not.toContain(HUB_RELAY_COMPUTERS_METHOD)
    // The send limits stay: they cover every chat send path, not just the relay.
    expect(names).toContain(CHAT_SEND_LIMIT_METHOD)
  })

  it('keeps no grant by default', () => {
    expect(overhedgeGrants().hidden).toBe(true)
  })
})
