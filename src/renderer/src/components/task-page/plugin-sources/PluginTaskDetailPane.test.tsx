// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { registerDemoTaskSource } from '../../../../../shared/plugins/tasks/demo-plugin-task-source.fake'
import { TooltipProvider } from '@/components/ui/tooltip'
import { PluginTaskDetailPane } from './PluginTaskDetailPane'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('asks for comments and option lists only once they are opened, and never for the task again', async () => {
  const handlers = new Map<string, (args: unknown) => unknown>()
  registerDemoTaskSource((id, handler) => handlers.set(id, handler), {
    tasks: [
      {
        id: 'T-1',
        title: 'One',
        status: 'to-do',
        edits: {
          tags: ['api'],
          assignees: [],
          priority: null,
          due: null,
          comments: [{ id: 'c1', author: 'Kim Poe', bodyMarkdown: 'Hello there' }]
        }
      }
    ]
  })
  const calls: string[] = []
  vi.stubGlobal('api', {
    plugins: {
      invokeCommand: async ({ commandId, args }: { commandId: string; args: object }) => {
        calls.push(String(Reflect.get(args, 'actionId') ?? commandId))
        return handlers.get(commandId)?.(args)
      }
    }
  })
  render(
    <TooltipProvider>
      <PluginTaskDetailPane
        target={{ pluginKey: 'p', sourceId: 'demo' }}
        item={{ id: 'T-1', title: 'One' }}
        canGet
        canAct
        onChanged={() => {}}
        onItemUpdated={() => {}}
      />
    </TooltipProvider>
  )
  // Why a long wait: the controls mount after the body, and a loaded runner can take over a second.
  fireEvent.click(await screen.findByRole('button', { name: 'Remove api' }, { timeout: 10_000 }))
  await waitFor(() => expect(calls).toEqual(['taskSource.demo.get', 'tags.remove']))

  fireEvent.click(screen.getByRole('button', { name: 'Comments' }))
  await screen.findByText('Hello there')
  expect(calls).toEqual(['taskSource.demo.get', 'tags.remove', 'comments.list'])
})
