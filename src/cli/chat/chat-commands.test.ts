// Overhedge: `orca chat list | send | reply` are routed, documented and parse their switches.
import { describe, expect, it } from 'vitest'
import { HANDLER_GROUPS } from '../dispatch/handler-group-manifest'
import { CLI_BOOLEAN_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { COMMAND_SPECS } from '../specs/index'
import { OVERHEDGE_CHAT_COMMAND_SPECS } from './chat-specs'

const HANDLER_COMMAND_KEYS = new Set(HANDLER_GROUPS.flatMap((group) => [...group.keys]))

describe('orca chat commands', () => {
  // Loading every spec and the whole handler group takes ~5 s alone and over 12 s in a busy full
  // run; the default 30 s is too close.
  it('routes every handler the module exports, and every spec', async () => {
    const group = HANDLER_GROUPS.find((entry) => entry.name === 'overhedge-chat')
    const handlers = await group?.load()
    expect([...(group?.keys ?? [])].sort()).toEqual(Object.keys(handlers ?? {}).sort())
    for (const spec of OVERHEDGE_CHAT_COMMAND_SPECS) {
      expect(HANDLER_COMMAND_KEYS.has(spec.path.join(' ')), spec.path.join(' ')).toBe(true)
      expect(COMMAND_SPECS).toContain(spec)
    }
    // Upstream's rename keeps its own handler.
    expect(HANDLER_COMMAND_KEYS.has('chat rename')).toBe(true)
  }, 90_000)

  it('parses --dry-run as a switch and --to/--host/--type as values', () => {
    expect(CLI_BOOLEAN_FLAGS.has('dry-run')).toBe(true)
    for (const flag of ['to', 'host', 'type', 'subject', 'body']) {
      expect(CLI_BOOLEAN_FLAGS.has(flag), flag).toBe(false)
    }
  })
})
