import { describe, expect, it } from 'vitest'
import { createPluginTaskCommentThread } from './plugin-task-comment-thread'
import type { PluginCommandInvoker } from './plugin-task-source-client'

const comment = (id: string) => ({ id, bodyMarkdown: id })
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function mount(itemId: string, invoke: PluginCommandInvoker) {
  return createPluginTaskCommentThread({
    target: { pluginKey: 'p', sourceId: 'demo' },
    itemId,
    invoke
  })
}

describe('plugin task comment thread', () => {
  it('puts older pages before the latest one without repeating a comment', async () => {
    const pages: Record<string, unknown> = {
      latest: { comments: [comment('c4'), comment('c3')], nextCursor: 'older' },
      older: { comments: [comment('c3'), comment('c2'), comment('c1')] }
    }
    const thread = mount('T-1', async ({ args }) => {
      const cursor: unknown = Reflect.get(Object(args), 'cursor')
      return pages[typeof cursor === 'string' ? cursor : 'latest']
    })
    thread.loadLatest()
    await settle()
    expect(thread.getState().comments.map(({ id }) => id)).toEqual(['c3', 'c4'])
    thread.loadOlder()
    await settle()
    expect(thread.getState().comments.map(({ id }) => id)).toEqual(['c1', 'c2', 'c3', 'c4'])
    expect(thread.getState().olderCursor).toBeNull()
  })

  it('gives a refused comment back with what was typed since, and keeps it for the next visit', async () => {
    let refuse = (_error: Error): void => {}
    const invoke: PluginCommandInvoker = () =>
      new Promise((_resolve, reject) => {
        refuse = reject
      })
    const thread = mount('T-2', invoke)
    thread.setDraft('first')
    thread.send()
    expect(thread.getState()).toMatchObject({
      draft: '',
      comments: [{ bodyMarkdown: 'first', sending: true }]
    })
    thread.setDraft('second')
    refuse(new Error('offline'))
    await settle()
    expect(thread.getState()).toMatchObject({
      draft: 'first\n\nsecond',
      comments: [],
      sendError: 'offline'
    })
    expect(mount('T-2', invoke).getState().draft).toBe('first\n\nsecond')
    expect(mount('T-3', invoke).getState().draft).toBe('')
  })
})
