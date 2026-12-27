// Overhedge: the version badge, its popover and a tool's update card in each state. Synthetic data only.
import type { ReactNode } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type {
  UpdateNoticeRun,
  UpdateNoticeTool
} from '../../../../../shared/update-notices/update-notice-contract'
import { pressTrigger, waitForElement } from '../fixture-support/overhedge-fixture-runtime'
import { ToolUpdateCard } from './ToolUpdateCard'
import { updateBadgeSummary } from './update-badge-summary'
import { UpdateBadge } from './UpdateBadge'
import { UpdateHostSection } from './UpdateHostSection'

const noop = (): void => {}

const CURRENT: UpdateNoticeTool = {
  id: 'acme-tools',
  name: 'Acme Tools',
  installed: '2026-12-20.1',
  available: '2026-12-20.1',
  updateAvailable: false,
  important: false,
  notes: '',
  run: null
}

const TOOL: UpdateNoticeTool = {
  ...CURRENT,
  available: '2026-12-24.2',
  updateAvailable: true,
  important: true,
  notes: [
    '## What changed',
    '',
    '- **Faster sync**: a large folder now takes seconds.',
    '- Reports keep their filters after a restart.',
    '- Read more in the [guide](https://acme.example/guide) ![and the release page](https://acme.example/page).'
  ].join('\n'),
  releaseUrl: 'https://acme.example/releases/2026-12-24.2',
  command: ['/opt/acme/bin/acme', 'update', '--to', '2026-12-24.2', '--channel', 'early access']
}

const RUN: UpdateNoticeRun = {
  runId: '00000000-0000-4000-8000-000000000001',
  version: TOOL.available,
  startedAt: Date.UTC(2026, 11, 24, 12),
  outcome: 'running',
  exitCode: null,
  progress: { step: 3, steps: 8, label: 'Installing packages' },
  manualSteps: [],
  terminal: { handle: 'fixture', ptyId: 'fixture' }
}

const STEPS = [
  'Quit every Acme window and open it again.',
  'Run "acme login" once and choose your team.'
]

const OUTPUT = [
  "$ /opt/acme/bin/acme update --to 2026-12-24.2 --channel 'early access'",
  'Downloading 2026-12-24.2 ... done',
  'Checking the download ... done',
  'Installing packages',
  'error: no space left on device',
  '$'
].join('\n')

/** The live terminal needs a real PTY, so its box holds the text one would show. */
const terminal = (): ReactNode => (
  <pre className="h-full overflow-hidden bg-background p-1.5 font-mono text-xs whitespace-pre-wrap">
    {OUTPUT}
  </pre>
)

function card(
  tool: UpdateNoticeTool,
  more: { offline?: boolean; error?: string; changed?: boolean } = {}
) {
  return (
    <div className="p-4">
      <ToolUpdateCard
        tool={tool}
        host="build-server"
        offline={more.offline ?? false}
        starting={false}
        choosing={false}
        changed={more.changed ?? false}
        ready={!more.changed}
        error={more.error ?? null}
        terminal={more.offline || !tool.run?.terminal ? null : terminal}
        onStart={noop}
        onChoose={noop}
        onDismiss={noop}
        onOpenRelease={noop}
      />
    </div>
  )
}

const notesRendered = async (frame: HTMLElement): Promise<void> => {
  await waitForElement(frame, 'strong')
}

export const cardAvailable = defineFixture({
  width: 392,
  interact: notesRendered,
  render: () => card({ ...TOOL, manualSteps: STEPS })
})
export const cardNoCommand = defineFixture({
  width: 392,
  interact: notesRendered,
  render: () => card({ ...TOOL, command: undefined })
})
export const cardRefused = defineFixture({
  width: 392,
  interact: notesRendered,
  render: () =>
    card(TOOL, {
      error: 'This update changed since it was shown. Look at it again before you start it.'
    })
})
export const cardChanged = defineFixture({
  width: 392,
  interact: notesRendered,
  render: () => card(TOOL, { changed: true })
})
export const cardWindowsRefused = defineFixture({
  width: 392,
  interact: notesRendered,
  render: () =>
    card({
      ...TOOL,
      command: ['C:\\Program Files\\Acme\\acme.cmd', 'update', '--to', '2026-12-24.2'],
      commandProblem: 'windows-program'
    })
})
export const cardLongCommand = defineFixture({
  width: 392,
  interact: notesRendered,
  render: () =>
    card({
      ...TOOL,
      command: [
        ...TOOL.command!,
        ...Array.from({ length: 12 }, (_, i) => `--option-${i}=value ${i}`)
      ]
    })
})
export const cardRunning = defineFixture({ width: 392, render: () => card({ ...TOOL, run: RUN }) })
export const cardRunningChoices = defineFixture({
  width: 392,
  render: () =>
    card({
      ...TOOL,
      run: {
        ...RUN,
        progress: { step: 2, steps: 8, label: 'Waiting for 2 chats: Weekly report, Data import' },
        choices: [
          { label: 'Update now', input: 'now' },
          { label: 'Cancel', input: 'stop' }
        ]
      }
    })
})
export const cardRunningNoProgress = defineFixture({
  width: 392,
  render: () => card({ ...TOOL, run: { ...RUN, progress: null } })
})
export const cardRunningOffline = defineFixture({
  width: 392,
  render: () => card({ ...TOOL, run: RUN }, { offline: true })
})
export const cardFailed = defineFixture({
  width: 392,
  render: () => card({ ...TOOL, run: { ...RUN, outcome: 'failed', exitCode: 1 } })
})
export const cardCancelled = defineFixture({
  width: 392,
  render: () =>
    card({
      ...TOOL,
      run: { ...RUN, outcome: 'failed', exitCode: 3, reason: 'Cancelled, nothing was changed' }
    })
})
export const cardStopped = defineFixture({
  width: 392,
  render: () => card({ ...TOOL, run: { ...RUN, outcome: 'failed', terminal: null } })
})
export const cardDone = defineFixture({
  width: 392,
  render: () =>
    card({
      ...CURRENT,
      installed: TOOL.available,
      available: TOOL.available,
      run: { ...RUN, outcome: 'succeeded', exitCode: 0 }
    })
})
const NEEDS_PERSON: UpdateNoticeTool = {
  ...CURRENT,
  installed: TOOL.available,
  available: TOOL.available,
  run: { ...RUN, outcome: 'action-required', exitCode: 0, manualSteps: STEPS }
}
export const cardNeedsPerson = defineFixture({ width: 392, render: () => card(NEEDS_PERSON) })
export const cardNeedsPersonNarrow = defineFixture({
  width: 300,
  render: () => card(NEEDS_PERSON)
})
export const cardAvailableNarrow = defineFixture({
  width: 300,
  interact: notesRendered,
  render: () => card(TOOL)
})

const NOTES_APP: UpdateNoticeTool = {
  ...CURRENT,
  id: 'sample-notes',
  name: 'Sample Notes',
  installed: '4.1',
  available: '4.1'
}
const LINTER: UpdateNoticeTool = {
  ...CURRENT,
  id: 'sample-linter',
  name: 'Sample Linter',
  installed: '0.9.3',
  available: '0.9.3',
  run: { ...RUN, outcome: 'failed', exitCode: 1 }
}

type FixtureHost = {
  name: string
  offline?: boolean
  overhedge: { build: number; available: number | null } | null
  tools: UpdateNoticeTool[]
}

function badge(sections: FixtureHost[]) {
  const own = sections[0]?.overhedge ?? null
  return (
    <div className="@container/status-bar flex h-6 items-center justify-end gap-4 bg-shell-frame px-3.5 text-xs whitespace-nowrap">
      <UpdateBadge
        build={own?.build ?? null}
        selfUpdate={own !== null && own.available !== null}
        summary={updateBadgeSummary(sections.map((section) => section.tools))}
      >
        {() =>
          sections.map((section, index) => (
            <UpdateHostSection
              key={section.name}
              name={section.name}
              offline={section.offline ?? false}
              overhedge={section.overhedge}
              tools={section.tools}
              onShowOverhedge={index === 0 ? noop : null}
              onShowTool={noop}
            />
          ))
        }
      </UpdateBadge>
    </div>
  )
}

const LOCAL: FixtureHost = {
  name: 'This computer',
  overhedge: { build: 84, available: null },
  tools: [CURRENT]
}
const HOSTS: FixtureHost[] = [
  { ...LOCAL, overhedge: { build: 84, available: 85 } },
  {
    name: 'build-server',
    overhedge: { build: 83, available: 85 },
    tools: [{ ...TOOL, installed: '2026-12-18.1' }, LINTER, NOTES_APP]
  },
  { name: 'old-laptop', offline: true, overhedge: null, tools: [NOTES_APP] }
]

const openPopover = async (frame: HTMLElement): Promise<void> => {
  await pressTrigger(await waitForElement<HTMLElement>(frame, '[data-update-badge]'))
  await waitForElement(document, '[data-slot="popover-content"] li')
}

export const badgeCurrent = defineFixture({ width: 1100, render: () => badge([LOCAL]) })
export const badgeUpdate = defineFixture({
  width: 1100,
  render: () => badge([{ ...LOCAL, tools: [TOOL] }])
})
export const badgeSeveralHosts = defineFixture({ width: 1100, render: () => badge(HOSTS) })
export const badgeMedium = defineFixture({ width: 800, render: () => badge(HOSTS) })
export const badgeNarrow = defineFixture({ width: 480, render: () => badge(HOSTS) })
export const popover = defineFixture({
  width: 1100,
  interact: openPopover,
  render: () => <div className="flex h-[440px] flex-col justify-end">{badge(HOSTS)}</div>
})
