import { describe, expect, it } from 'vitest'
import type { AgentSessionSlashCommand } from '../agent-session/agent-session-wire'
import { claudeHelpEntries, claudeHelpLine, filterClaudeHelpEntries } from './claude-chat-help'

// A served catalog: Claude's built-ins, a user command, a plugin command, skills, Orca's rows.
const catalog: AgentSessionSlashCommand[] = [
  { name: 'compact', kind: 'command', builtin: true, description: "Claude's compact" },
  { name: 'context', kind: 'command', builtin: true, description: 'Show current context usage' },
  { name: 'heapdump', kind: 'command', builtin: true },
  { name: 'deploy', kind: 'command', description: 'Deploy the app', argumentHint: '<env>' },
  { name: 'codex:review', kind: 'command' },
  { name: 'pdf', kind: 'skill', description: 'Read PDFs' },
  { name: 'memory', kind: 'command', description: "The user's own /memory" },
  { name: 'remote-control', kind: 'command' },
  { name: 'rc', kind: 'command' },
  {
    name: 'permissions',
    kind: 'command',
    description: 'Not in chat: mode picker and approval cards'
  },
  {
    name: 'status',
    kind: 'command',
    description: "Show this chat's Claude version, model, account, folder and MCP servers"
  }
]

describe('claudeHelpEntries', () => {
  const entries = claudeHelpEntries(catalog)
  const group = (name: string) => entries.find((entry) => entry.name === name)?.group

  it("lists Orca's own commands first, in their order, and only once", () => {
    expect(entries.slice(0, 3).map((entry) => entry.name)).toEqual(['model', 'effort', 'fast'])
    expect(entries.filter((entry) => entry.name === 'compact')).toHaveLength(1)
    expect(group('compact')).toBe('orca')
    expect(group('rc')).toBe('orca')
    expect(entries.some((entry) => entry.name === 'remote-control')).toBe(false)
  })

  it("sorts the session's rows into Claude Code, yours and plugins', and skills", () => {
    expect(group('context')).toBe('claude')
    expect(group('deploy')).toBe('custom')
    expect(group('codex:review')).toBe('custom')
    expect(group('pdf')).toBe('skill')
    expect(entries.find((entry) => entry.name === 'deploy')?.argumentHint).toBe('<env>')
  })

  it('lists terminal-only commands with their pointer, never the hidden or panel ones', () => {
    expect(group('permissions')).toBe('terminal')
    expect(entries.find((entry) => entry.name === 'permissions')?.description).toMatch(
      /mode picker/
    )
    expect(group('vim')).toBe('terminal')
    expect(group('status')).toBe('orca')
    expect(group('help')).toBe('orca')
    expect(group('hooks')).toBe('orca')
    expect(group('heapdump')).toBeUndefined()
  })

  it("keeps a name the session reports as the session's (drift guard)", () => {
    expect(group('memory')).toBe('custom')
  })

  it('works with no catalog yet', () => {
    const bare = claudeHelpEntries(undefined)
    expect(bare.some((entry) => entry.group === 'claude')).toBe(false)
    expect(bare.some((entry) => entry.name === 'permissions' && entry.group === 'terminal')).toBe(
      true
    )
  })
})

describe('filterClaudeHelpEntries', () => {
  const entries = claudeHelpEntries(catalog)

  it('matches names, with or without the slash, and descriptions', () => {
    expect(filterClaudeHelpEntries(entries, '/depl').map((entry) => entry.name)).toEqual(['deploy'])
    expect(filterClaudeHelpEntries(entries, 'PDFS').map((entry) => entry.name)).toEqual(['pdf'])
    expect(filterClaudeHelpEntries(entries, '  ')).toHaveLength(entries.length)
  })
})

describe('claudeHelpLine', () => {
  it('names the commands by group and counts skills', () => {
    const line = claudeHelpLine(claudeHelpEntries(catalog))
    expect(line).toMatch(/^Orca: \/model, \/effort/)
    expect(line).toContain('Claude Code: /context')
    expect(line).toContain("Yours and plugins': /codex:review, /deploy, /memory")
    expect(line).toContain('1 skills (type / to list them)')
    expect(line).toContain('Terminal only: ')
    expect(line).toMatch(/\/help opens the full list with descriptions\.$/)
  })

  it('caps long lists', () => {
    const many: AgentSessionSlashCommand[] = Array.from({ length: 45 }, (_, index) => ({
      name: `cmd-${String(index).padStart(2, '0')}`,
      kind: 'command'
    }))
    expect(claudeHelpLine(claudeHelpEntries(many))).toContain('/cmd-39 and 5 more')
  })
})
