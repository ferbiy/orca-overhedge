// Overhedge: an editable plugin task; see docs/reference/plugin-authoring.md "Editing a task".
import type React from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import {
  registerDemoTaskSource,
  type DemoTask
} from '../../../../../shared/plugins/tasks/demo-plugin-task-source.fake'
import type { PluginTaskItem } from '../../../../../shared/plugins/tasks/plugin-task-source-schema'
import { PluginTaskDetailPane } from './PluginTaskDetailPane'

const TARGET = { pluginKey: 'overhedge.demo-tasks', sourceId: 'demo' }
const ITEM: PluginTaskItem = {
  id: 'DEMO-104',
  title: 'Retry webhooks with backoff',
  status: { label: 'In progress', tone: 'active', color: '#5f55ee', value: 'in-progress' },
  url: 'https://app.clickup.example/t/DEMO-104'
}

// Placeholder data only. Future comment times read "this minute", so shots do not age.
function demoTask(): DemoTask {
  return {
    id: ITEM.id,
    title: ITEM.title,
    status: 'in-progress',
    edits: {
      tags: ['api', 'billing'],
      assignees: ['u1', 'u3'],
      priority: 'high',
      due: { date: '2099-03-14', time: '16:30' },
      comments: [
        {
          id: 'c3',
          author: 'Sam Roe',
          bodyMarkdown: 'Works on staging. The retry cap is **5**, see `retry.ts`.',
          createdAt: '2099-05-01T10:00:00Z'
        },
        {
          id: 'c2',
          author: 'Alex Doe',
          bodyMarkdown: 'Should a 4xx answer be retried too?',
          createdAt: '2099-05-01T10:00:00Z',
          replyCount: 2
        },
        { id: 'c1', author: 'Kim Poe', bodyMarkdown: 'First.', createdAt: '2099-05-01T10:00:00Z' }
      ]
    }
  }
}

function setup(refuse?: string): void {
  const handlers = new Map<string, (args: unknown) => unknown>()
  registerDemoTaskSource((id, handler) => handlers.set(id, handler), { tasks: [demoTask()] })
  Reflect.set(window.api, 'plugins', {
    ...window.api.plugins,
    invokeCommand: async ({ commandId, args }: { commandId: string; args?: unknown }) => {
      if (refuse && args && typeof args === 'object' && Reflect.get(args, 'actionId') === refuse) {
        throw new Error('The tracker is read-only for you.')
      }
      return handlers.get(commandId)?.(args)
    }
  })
}

function Pane(): React.JSX.Element {
  return (
    <div className="h-[640px] rounded-md border border-border/50">
      <PluginTaskDetailPane
        target={TARGET}
        item={ITEM}
        canGet
        canAct
        onChanged={() => {}}
        onItemUpdated={() => {}}
      />
    </div>
  )
}

async function press(name: string): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const button = [
      ...document.querySelectorAll<HTMLElement>('button, [role="menuitem"], [role="option"]')
    ].find(
      (node) =>
        node.getAttribute('aria-label') === name || node.textContent?.trim().startsWith(name)
    )
    if (button) {
      button.click()
      await new Promise((resolve) => setTimeout(resolve, 200))
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`no control named ${name}`)
}

const base = { width: 760, setup: () => setup(), render: () => <Pane /> }

export const properties = defineFixture(base)
export const tagPicker = defineFixture({ ...base, interact: () => press('Add tag') })
export const assigneePicker = defineFixture({ ...base, interact: () => press('Add assignee') })
export const priorityMenu = defineFixture({ ...base, interact: () => press('High') })
export const duePicker = defineFixture({ ...base, interact: () => press('Sat, Mar 14, 2099') })
export const comments = defineFixture({ ...base, interact: () => press('Comments') })
export const refused = defineFixture({
  ...base,
  setup: () => setup('tags.remove'),
  interact: () => press('Remove billing')
})
