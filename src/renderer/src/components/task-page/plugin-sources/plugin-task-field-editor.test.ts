import { describe, expect, it } from 'vitest'
import type { PluginTaskFields } from '../../../../../shared/plugins/tasks/plugin-task-edit-schema'
import { createPluginTaskFieldEditor } from './plugin-task-field-editor'
import type { PluginCommandInvoker } from './plugin-task-source-client'

const API = { value: 'api', label: 'api' }
const DOCS = { value: 'docs', label: 'docs' }
const HIGH = { value: 'high', label: 'High' }
const LOW = { value: 'low', label: 'Low' }
const FIELDS: PluginTaskFields = { tags: [API, DOCS], priority: null, due: null }

/** A tracker whose answers the test gives, in the order the requests came. */
function heldTracker() {
  const requests: { args: unknown; accept: () => void; refuse: (message: string) => void }[] = []
  const invoke: PluginCommandInvoker = ({ args }) =>
    new Promise((resolve, reject) => {
      requests.push({
        args,
        accept: () => resolve({}),
        refuse: (message) => reject(new Error(message))
      })
    })
  return { requests, invoke }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function mount() {
  const tracker = heldTracker()
  const committed: PluginTaskFields[] = []
  const editor = createPluginTaskFieldEditor({
    target: { pluginKey: 'p', sourceId: 'demo' },
    itemId: 'T-1',
    invoke: tracker.invoke,
    onCommitted: (fields) => committed.push(fields)
  })
  editor.subscribe(() => {})
  editor.rebase(FIELDS, editor.mark())
  return { ...tracker, editor, committed }
}

describe('plugin task field editor', () => {
  it('shows an edit at once and puts only that value back when the source refuses it', async () => {
    const { editor, requests, committed } = mount()
    editor.edit({ field: 'tags', change: 'remove', option: API })
    editor.edit({ field: 'priority', option: HIGH })
    expect(editor.getState().fields).toEqual({ tags: [DOCS], priority: HIGH, due: null })
    await settle()

    requests[1].accept()
    requests[0].refuse('read-only')
    await settle()
    expect(editor.getState()).toEqual({
      fields: { tags: [API, DOCS], priority: HIGH, due: null },
      errors: { tags: 'read-only' }
    })
    expect(committed.at(-1)?.tags).toEqual([API, DOCS])

    editor.edit({ field: 'tags', change: 'remove', option: API })
    expect(editor.getState().errors).toEqual({})
  })

  it('sends edits of one field in order, so the last pick wins at the source too', async () => {
    const { editor, requests } = mount()
    editor.edit({ field: 'priority', option: HIGH })
    editor.edit({ field: 'priority', option: LOW })
    await settle()
    expect(requests.map(({ args }) => args)).toMatchObject([
      { itemId: 'T-1', actionId: 'priority.set', value: 'high' }
    ])
    requests[0].accept()
    await settle()
    expect(editor.getState().fields?.priority).toEqual(LOW)
    expect(requests[1].args).toMatchObject({ actionId: 'priority.set', value: 'low' })
  })

  it('keeps an accepted edit when an answer asked for before it arrives after it', async () => {
    const { editor, requests } = mount()
    const mark = editor.mark()
    editor.edit({ field: 'due', due: { date: '2026-03-14' } })
    await settle()
    requests[0].accept()
    await settle()
    editor.rebase(FIELDS, mark)
    expect(editor.getState().fields?.due).toEqual({ date: '2026-03-14' })
    editor.rebase(FIELDS, editor.mark())
    expect(editor.getState().fields?.due).toBeNull()
  })
})
