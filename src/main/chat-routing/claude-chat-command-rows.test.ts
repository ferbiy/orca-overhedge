import { describe, expect, it } from 'vitest'
import type { AgentSessionSlashCommand } from '../../shared/agent-session/agent-session-wire'
import { withClaudeChatCommandRows } from './claude-chat-command-rows'

const catalog: AgentSessionSlashCommand[] = [
  { name: 'compact', kind: 'command', builtin: true },
  { name: 'heapdump', kind: 'command', builtin: true },
  { name: '__remote-workflow', kind: 'command', builtin: true },
  { name: 'workflow-launch-exec', kind: 'command', builtin: true },
  { name: 'memory', kind: 'skill', description: "The user's own memory skill" }
]

describe('withClaudeChatCommandRows', () => {
  it('hides internal entries and lists terminal-only commands as Not in chat', () => {
    const rows = withClaudeChatCommandRows('claude', catalog)!
    const names = rows.map((row) => row.name)
    expect(names).not.toContain('heapdump')
    expect(names).not.toContain('__remote-workflow')
    expect(names).not.toContain('workflow-launch-exec')
    expect(rows.find((row) => row.name === 'permissions')).toEqual({
      name: 'permissions',
      kind: 'command',
      description: 'Not in chat: mode picker and approval cards'
    })
    expect(names).toEqual(expect.arrayContaining(['help', 'status', 'hooks', 'rewind', 'login']))
    // Terminal-only commands with nothing to point at stay out of the menu.
    expect(names).not.toContain('vim')
  })

  it("keeps the session's own row for a name it reports (drift guard)", () => {
    const rows = withClaudeChatCommandRows('claude', catalog)!
    expect(rows.filter((row) => row.name === 'memory')).toEqual([catalog[4]])
  })

  it('returns the same array for the same catalog', () => {
    expect(withClaudeChatCommandRows('claude', catalog)).toBe(
      withClaudeChatCommandRows('claude', catalog)
    )
  })

  it('leaves other agents and unknown catalogs alone', () => {
    expect(withClaudeChatCommandRows('codex', catalog)).toBe(catalog)
    expect(withClaudeChatCommandRows('claude', undefined)).toBeUndefined()
  })

  it("gives a command Orca has a panel for its panel's description", () => {
    const status = withClaudeChatCommandRows('claude', catalog)!.find(
      (row) => row.name === 'status'
    )
    expect(status?.description).toBe(
      "Show this chat's Claude version, model, account, folder and MCP servers"
    )
  })
})
