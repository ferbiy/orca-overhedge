// Overhedge: the panel's arrow in a long chat drawn by the real transcript (virtualized, rows of
// uneven height, older history read page by page, a running turn that keeps growing). Each
// fixture presses the arrow once and fails unless the card ends up in view and stays there.
// Synthetic text only.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { openSessionDecisionState } from '../../../../../shared/overhedge-decisions/decision-session'
import { NativeChatMessageList } from '../../native-chat/NativeChatMessageList'
import { NativeChatVisualOwnerContext } from '@/lib/agent-session/tab-identity/native-chat-visual-owner'
import { structuredAgentSessionDraftScopeKey } from '@/store/native-chat/drafts/native-chat-draft-scope'
import type { NativeChatLiveSession } from '../../native-chat/session/terminal/read/native-chat-live-session-contract'
import { expandDecisions } from './decision-collapse-store'
import { clearDecisionAnswers } from './decision-answers-store'
import { publishOpenDecisions } from './decision-session-store'
import {
  ComposerStandIn,
  Panel,
  TWO,
  agentMessage,
  words
} from './decisions-fixture-parts.test-fixture'

const ROWS = 240
const PAGE = 40
const TARGET = 'row-20'
/** The chat goes still after these, so a screenshot is always the same. */
const GROWTH = 60
const ARRIVALS = 40
const NEAR_TARGET = `row-${ROWS - 9}`

/** Rows whose drawn height is far from any estimate by text length: lists, code, short notes. */
function filler(index: number): string {
  const lines = Array.from(
    { length: 3 + ((index * 7) % 12) },
    (_, line) => `- Step ${line + 1}: checked batch ${index}-${line}`
  )
  const snippet = ['```ts', ...lines.map((_, line) => `const part${line} = read(${index})`), '```']
  return [
    [`Worker note ${index}: the batch finished without errors.`],
    [`Progress on batch ${index}:`, '', ...lines],
    [`The reader for batch ${index} now looks like this:`, '', ...snippet],
    [`## Batch ${index}`, '', 'The numbers match the last run. '.repeat(1 + (index % 9))]
  ][index % 4]!.join('\n')
}

const START = Date.UTC(2026, 11, 20, 9)
const LEAD = 'The review found one more thing to check here.\n\n'
const FOLDED_TURN = 'row-0'

function chatRows({ decisionRow, lead = 0, folded }: JumpCase): NativeChatMessage[] {
  const at = Number(decisionRow.slice(4))
  return Array.from({ length: ROWS }, (_, index) => {
    const id = `row-${index}`
    const content = id === decisionRow ? `${LEAD.repeat(lead)}${TWO}` : filler(index)
    const message = agentMessage({ id, content })
    return {
      ...message,
      // Work after the question makes its settled turn fold it away.
      blocks:
        folded && index === at + 1
          ? [{ type: 'tool-call' as const, name: 'Bash', input: { command: 'run checks' } }]
          : message.blocks,
      role: index === 0 ? 'user' : 'assistant',
      timestamp: START + index * 60_000
    }
  })
}

type JumpCase = {
  decisionRow: string
  /** Newest rows loaded at first; older ones come a page at a time. */
  loaded: number
  pageMs: number
  /** Ms between new rows landing above the view, each moving the scroll to hold it still. */
  appendMs?: number
  /** Lines of text before the decisions in their message. */
  lead?: number
  /** The decisions sit in a finished turn, hidden behind its "Worked for" line. */
  folded?: boolean
}

const SETTLED = new Map([[FOLDED_TURN, { startedAt: START, workedSeconds: 90 }]])

function LongChat({
  sessionId,
  config
}: {
  sessionId: string
  config: JumpCase
}): React.JSX.Element {
  const { loaded, pageMs, appendMs = 0, folded } = config
  const all = useMemo(() => chatRows(config), [config])
  const [from, setFrom] = useState(ROWS - loaded)
  const [paging, setPaging] = useState(false)
  const [grown, setGrown] = useState(1)
  const [appended, setAppended] = useState(0)
  const first = useRef(from)
  useEffect(() => {
    const timer = setInterval(() => setGrown((count) => Math.min(GROWTH, count + 1)), 120)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (appendMs === 0) {
      return undefined
    }
    const timer = setInterval(() => setAppended((count) => Math.min(ARRIVALS, count + 1)), appendMs)
    return () => clearInterval(timer)
  }, [appendMs])
  const loadEarlier = useCallback(async () => {
    if (first.current === 0) {
      return 'exhausted' as const
    }
    setPaging(true)
    await new Promise((resolve) => setTimeout(resolve, pageMs))
    first.current = Math.max(0, first.current - PAGE)
    setFrom(first.current)
    setPaging(false)
    return 'applied' as const
  }, [pageMs])
  const messages = useMemo(
    () => [
      ...all.slice(from),
      ...Array.from({ length: appended }, (_, index) => ({
        ...agentMessage({ id: `new-${index}`, content: filler(index) }),
        // No time of its own: it draws before the rows on screen.
        timestamp: null
      })),
      {
        ...agentMessage({
          id: 'live',
          content: Array.from({ length: grown }, (_, line) => `- Running check ${line + 1}`).join(
            '\n'
          )
        }),
        timestamp: START + 100 * ROWS * 60_000
      }
    ],
    [all, appended, from, grown]
  )
  const session: NativeChatLiveSession = {
    messages,
    agent: 'claude',
    sessionId,
    status: folded ? 'ready' : 'working',
    readPhase: 'ready',
    readCurrent: true,
    hasMore: from > 0,
    loadingEarlier: paging,
    olderHistoryGeneration: 0,
    initialHistoryAutoLoad: false,
    loadEarlier
  }
  const owner = useMemo(
    () => ({ target: { kind: 'local' as const }, sessionId, worktreeId: 'fixture' }),
    [sessionId]
  )
  return (
    <div
      data-still={grown === GROWTH && (appendMs === 0 || appended === ARRIVALS) ? '' : undefined}
      data-native-chat-root="true"
      className="native-chat-appearance relative flex h-[640px] flex-col bg-chat-canvas"
    >
      <NativeChatVisualOwnerContext.Provider value={owner}>
        <NativeChatMessageList
          session={session}
          isWorking={!folded}
          expandSignal={false}
          settledTurns={folded ? SETTLED : undefined}
        />
      </NativeChatVisualOwnerContext.Provider>
      <Panel scopeKey={structuredAgentSessionDraftScopeKey(sessionId)} sessionId={sessionId} />
      <ComposerStandIn />
    </div>
  )
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function cardInView(frame: HTMLElement, id: string): boolean {
  const view = frame.querySelector('[data-native-chat-scroll]')?.getBoundingClientRect()
  const card = frame.querySelector(`[data-overhedge-decision="${id}"]`)?.getBoundingClientRect()
  return (
    view !== undefined && card !== undefined && card.top >= view.top && card.bottom <= view.bottom
  )
}

async function pressOnce(frame: HTMLElement, id: string): Promise<void> {
  await pause(500)
  frame.querySelector<HTMLElement>(`[data-overhedge-decision-show="${id}"]`)?.click()
  const deadline = performance.now() + 12_000
  while (!cardInView(frame, id)) {
    if (performance.now() > deadline) {
      throw new Error(`One press of the arrow did not bring ${id} into view.`)
    }
    await pause(50)
  }
  // The running turn and late row measurements must not pull it away again.
  await pause(1500)
  while (!frame.querySelector('[data-still]')) {
    await pause(50)
  }
  if (!cardInView(frame, id)) {
    throw new Error(`The view left ${id} after one press of the arrow.`)
  }
}

function jump(name: string, config: JumpCase) {
  const sessionId = `fixture-jump-${name}`
  const scopeKey = structuredAgentSessionDraftScopeKey(sessionId)
  return defineFixture({
    width: 760,
    setup: () => {
      clearDecisionAnswers(scopeKey)
      expandDecisions(scopeKey)
      const { open, superseded } = openSessionDecisionState(chatRows(config), words)
      publishOpenDecisions(scopeKey, open, superseded)
    },
    render: () => <LongChat sessionId={sessionId} config={config} />,
    interact: (frame) => pressOnce(frame, `${config.decisionRow}#1`)
  })
}

const UP = { decisionRow: TARGET, loaded: ROWS, pageMs: 0 }

/** Loaded, a few rows above the view. */
export const nearPressed = jump('near', { ...UP, decisionRow: NEAR_TARGET })
/** Loaded but not drawn. */
export const farPressed = jump('far', UP)
/** Five slow pages up. */
export const unloadedPressed = jump('unloaded', { ...UP, loaded: PAGE, pageMs: 1200 })
/** Drawn just above the view while rows keep arriving above it. */
export const busyPressed = jump('busy', { ...UP, decisionRow: `row-${ROWS - 4}`, appendMs: 150 })
/** The decisions close a message taller than the view. */
export const longPressed = jump('long', { ...UP, lead: 40 })
export const foldedPressed = jump('folded', { ...UP, folded: true })
