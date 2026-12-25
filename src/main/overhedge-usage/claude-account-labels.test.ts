import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { labelClaudeAccountRows } from './claude-account-labels'

const DATA = '/data/orca'
const directory = {
  accounts: [{ id: 'aaaa', email: 'work@example.com' }],
  accountHome: (id: string) => `${DATA}/claude-profiles/${id}/home`,
  systemDefaultHome: join(homedir(), '.claude')
}
const row = (home: string | null, tokens: number) => ({
  home,
  sessions: 1,
  totalTokens: tokens,
  estimatedCostUsd: tokens / 10
})

describe('labelClaudeAccountRows', () => {
  it('names managed accounts, the System default, other folders and Unattributed', () => {
    const rows = labelClaudeAccountRows(
      [
        row(`${DATA}/claude-profiles/aaaa/home`, 50),
        row(`${DATA}/claude-profiles/gone/home`, 40),
        row(join(homedir(), '.claude'), 30),
        row('/opt/claude-wrapper', 20),
        row(null, 10)
      ],
      directory
    )
    expect(rows.map((item) => [item.kind, item.accountId, item.label])).toEqual([
      ['managed', 'aaaa', 'work@example.com'],
      ['managed', 'gone', null],
      ['system', null, 'System default'],
      ['other', null, '/opt/claude-wrapper'],
      ['unattributed', null, null]
    ])
  })

  it('merges two folders that name the same account', () => {
    const rows = labelClaudeAccountRows(
      [row(`${DATA}/claude-profiles/aaaa/home`, 50), row(`${DATA}/claude-profiles/aaaa/home/`, 10)],
      directory
    )
    expect(rows).toEqual([
      {
        kind: 'managed',
        accountId: 'aaaa',
        label: 'work@example.com',
        sessions: 2,
        totalTokens: 60,
        estimatedCostUsd: 6
      }
    ])
  })
})
