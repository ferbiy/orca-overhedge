// Overhedge: the chat directory is this host's rows plus each paired server's, read the way the
// composer's "Open chats" reads them.
import { describe, expect, it } from 'vitest'
import { buildChatDirectory } from './chat-directory'
import { parseChatDirectory } from '../../shared/chat-routing/chat-directory-contracts'

const chat = {
  address: 'orca_session_id:remote-0001',
  kind: 'chat' as const,
  agent: 'claude',
  state: 'waiting' as const,
  workspace: 'maestro',
  title: 'MAESTRO',
  userName: 'MAESTRO',
  updatedAt: 5
}

describe('buildChatDirectory', () => {
  it('lists this host first, then each paired server with its --on value', async () => {
    const calls: string[] = []
    const directory = await buildChatDirectory({
      localLabel: 'mac',
      localRows: async () => [{ ...chat, address: 'term_abc', kind: 'terminal' }],
      paired: {
        servers: async () => [
          { environmentId: 'env-1', label: 'orca-ide' },
          { environmentId: 'env-2', label: null }
        ],
        call: async (environmentId, method) => {
          calls.push(`${environmentId} ${method}`)
          if (environmentId === 'env-2') {
            throw Object.assign(new Error('timeout'), { code: 'timeout' })
          }
          return { hosts: [{ hostId: 'local', chats: [chat] }] }
        }
      }
    })
    expect(calls).toEqual(['env-1 agent.listOpenChats', 'env-2 agent.listOpenChats'])
    expect(directory.hosts).toEqual([
      {
        hostId: 'local',
        label: 'mac',
        chats: [{ ...chat, address: 'term_abc', kind: 'terminal' }]
      },
      {
        hostId: 'runtime:env-1',
        environmentId: 'env-1',
        label: 'orca-ide',
        selector: 'orca-ide',
        chats: [chat]
      },
      {
        hostId: 'runtime:env-2',
        environmentId: 'env-2',
        label: 'env-2',
        selector: 'env-2',
        chats: [],
        unreachable: true
      }
    ])
    // What the CLI reads back is what the host built.
    expect(parseChatDirectory(JSON.parse(JSON.stringify(directory)))).toEqual(directory)
  })

  it('asks no paired server for a local-only read', async () => {
    let asked = false
    const directory = await buildChatDirectory(
      {
        localLabel: 'mac',
        localRows: async () => [],
        paired: {
          servers: async () => {
            asked = true
            return []
          },
          call: async () => ({})
        }
      },
      { localOnly: true }
    )
    expect(asked).toBe(false)
    expect(directory.hosts.map((host) => host.hostId)).toEqual(['local'])
  })

  it('skips a malformed host or row in an answer, never the rest', () => {
    expect(
      parseChatDirectory({
        hosts: [{ hostId: 'local', label: 'mac', chats: [chat, { address: 'bad' }] }, { nope: 1 }]
      })
    ).toEqual({ hosts: [{ hostId: 'local', label: 'mac', chats: [chat] }] })
    expect(parseChatDirectory('nope')).toBeNull()
  })
})
