// Overhedge: the Team panel at a narrow and a wide width: active, idle, dimmed (quiet) and
// unavailable rows, a row with open decisions and a schedule, its thread with a reply, an empty
// server, a failed read, and the add-server form. Synthetic people, projects and text only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { TeamStatus, TeamThread } from '../../../../../shared/overhedge-team/team-contract'
import type { OverhedgeTeamServer } from '../../../../../shared/rpc-contract/overhedge-team-params'
import { OverhedgeTeamPanelView, type OverhedgeTeamPanelViewProps } from './OverhedgeTeamPanelView'
import { OverhedgeTeamAddServerForm } from './OverhedgeTeamPanel'

const NOW = Date.parse('2026-12-16T12:00:00Z')
const MIN = 60_000
const NARROW = 420
const WIDE = 1000

const SERVER: OverhedgeTeamServer = {
  id: '00000000-0000-4000-8000-000000000001',
  server: 'team-server',
  person: 'olena',
  endpoint: 'ws://team-server.example:6768'
}

const STATUS: TeamStatus = {
  you: 'olena',
  generatedAt: NOW,
  forYou: [],
  orchestrators: [
    {
      routeId: 'team-olena--atlas-orch',
      chat: 'atlas-orch',
      project: 'atlas',
      owner: 'taras',
      state: 'active',
      lastActivityAt: NOW - 2 * MIN,
      turnRunning: true,
      work: { source: 'orchestration', text: 'Billing export rewrite (3/7 tasks done, 2 running)' },
      openDecisions: [
        'Drop the old invoices_v1 table now, or keep it 30 days?',
        'Ship the export behind a flag first?'
      ],
      scheduled: ['Thu 18:00 UTC: restart of the atlas API for the release']
    },
    {
      routeId: 'team-olena--harbor-orch',
      chat: 'harbor-orch',
      project: 'harbor',
      owner: 'olena',
      state: 'active',
      lastActivityAt: NOW - 95 * MIN,
      turnRunning: false,
      work: { source: 'summary', text: 'Waiting for the CI run on the mobile build to finish.' },
      openDecisions: [],
      scheduled: []
    },
    {
      routeId: 'team-olena--lumen-orch',
      chat: 'lumen-orch',
      project: 'lumen',
      owner: 'marko',
      state: 'active',
      lastActivityAt: NOW - 3 * 24 * 60 * MIN,
      turnRunning: false,
      work: { source: 'summary', text: 'Paused until the design review; nothing running.' },
      openDecisions: ['Which of the two onboarding layouts goes to the beta group?'],
      scheduled: []
    },
    {
      routeId: 'team-olena--relay-orch',
      chat: 'relay-orch',
      project: null,
      owner: null,
      state: 'unavailable',
      lastActivityAt: null,
      turnRunning: false,
      work: null,
      openDecisions: [],
      scheduled: []
    }
  ]
}

const THREAD: TeamThread = {
  routeId: 'team-olena--atlas-orch',
  messages: [
    {
      id: 'xr_1',
      text: 'Taras is out today. Is the export safe to demo at 15:00?',
      at: NOW - 40 * MIN,
      state: 'answered',
      reply: {
        text: 'Yes for the CSV export; the PDF part is still behind a flag. I will not change anything before Taras approves the table drop.',
        at: NOW - 38 * MIN
      }
    },
    {
      id: 'xr_2',
      text: 'Thanks. Ping me here if the restart moves.',
      at: NOW - 3 * MIN,
      state: 'delivered',
      reply: null
    }
  ]
}

function props(overrides: Partial<OverhedgeTeamPanelViewProps> = {}): OverhedgeTeamPanelViewProps {
  return {
    server: SERVER,
    servers: [SERVER],
    onServer: () => {},
    load: { kind: 'ready', status: STATUS },
    now: NOW,
    selectedRouteId: null,
    onSelect: () => {},
    thread: null,
    draft: '',
    onDraft: () => {},
    onSend: () => {},
    sending: false,
    sendError: null,
    onRefresh: () => {},
    onAddServer: () => {},
    onRemoveServer: () => {},
    ...overrides
  }
}

function both(overrides: Partial<OverhedgeTeamPanelViewProps>) {
  const render = () => <OverhedgeTeamPanelView {...props(overrides)} />
  return {
    narrow: defineFixture({ width: NARROW, render }),
    wide: defineFixture({ width: WIDE, render })
  }
}

const list = both({})
export const rowsNarrow = list.narrow
export const rowsWide = list.wide

const opened = both({
  selectedRouteId: 'team-olena--atlas-orch',
  thread: { kind: 'ready', thread: THREAD },
  draft: 'Can you move the restart to Friday?'
})
export const threadNarrow = opened.narrow
export const threadWide = opened.wide

const quiet = both({
  selectedRouteId: 'team-olena--lumen-orch',
  thread: { kind: 'ready', thread: { routeId: 'team-olena--lumen-orch', messages: [] } }
})
export const dimmedRowOpenNarrow = quiet.narrow
export const dimmedRowOpenWide = quiet.wide

const refused = both({
  selectedRouteId: 'team-olena--atlas-orch',
  thread: { kind: 'ready', thread: THREAD },
  draft: 'Another one',
  sendError: 'Too many messages; wait a minute.'
})
export const sendRefusedWide = refused.wide

const empty = both({ load: { kind: 'ready', status: { ...STATUS, orchestrators: [] } } })
export const emptyNarrow = empty.narrow

const failed = both({ load: { kind: 'error', message: 'The team server could not be reached.' } })
export const unreachableWide = failed.wide

export const addServerNarrow = defineFixture({
  width: NARROW,
  render: () => (
    <OverhedgeTeamAddServerForm
      text=""
      error={null}
      busy={false}
      onText={() => {}}
      onSubmit={() => {}}
      onCancel={null}
    />
  )
})

export const addServerInvalidWide = defineFixture({
  width: WIDE,
  render: () => (
    <OverhedgeTeamAddServerForm
      text='{ "v": 1 }'
      error="This is not a valid team access file."
      busy={false}
      onText={() => {}}
      onSubmit={() => {}}
      onCancel={() => {}}
    />
  )
})
