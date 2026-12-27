// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionDecision } from '../../../../../shared/overhedge-decisions/decision-session'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  resetDecisionAnswersForTests,
  removeDecisionAnswer,
  setDecisionAnswer,
  useDecisionAnswers
} from './decision-answers-store'
import { showDecisionInChat } from './decision-show'
import { OverhedgeDecisionAnswersDock } from './OverhedgeDecisionsPopover'

// Radix positions and portals the real popover; here it is a plain open/closed switch, so the
// tests read the dock's own behaviour (Esc, click outside and focus return are Radix's).
vi.mock('@/components/ui/popover', async () => {
  const { cloneElement, createContext, createElement, useContext } = await import('react')
  type Open = { open: boolean; change: (next: boolean) => void }
  const OpenContext = createContext<Open>({ open: false, change: () => {} })
  return {
    Popover: ({
      open,
      onOpenChange,
      children
    }: {
      open?: boolean
      onOpenChange?: (next: boolean) => void
      children: React.ReactNode
    }) =>
      createElement(
        OpenContext.Provider,
        { value: { open: open === true, change: (next: boolean) => onOpenChange?.(next) } },
        children
      ),
    PopoverAnchor: ({ children }: { children: React.ReactNode }) => children,
    PopoverTrigger: ({ children }: { children: React.ReactElement<{ onClick?: () => void }> }) => {
      const { open, change } = useContext(OpenContext)
      return cloneElement(children, { onClick: () => change(!open) })
    },
    PopoverContent: ({
      children,
      'aria-label': label
    }: {
      children: React.ReactNode
      'aria-label'?: string
    }) => {
      const { open } = useContext(OpenContext)
      return open ? createElement('div', { role: 'dialog', 'aria-label': label }, children) : null
    }
  }
})

const SCOPE = 'popover-test'
const LONG_QUESTION =
  'The retry queue holds about four thousand failed webhook deliveries from last week; should I replay all of them after the deploy, replay only the recent ones, or drop them?'
const LONG_OPTION =
  'Replay all of them after the deploy, throttled to fifty per second so the partner API holds'

function decision(messageId: string, index: number, number: number): SessionDecision {
  return {
    id: `${messageId}#${index}`,
    messageId,
    index,
    number,
    question: number === 1 ? LONG_QUESTION : `Question ${number}?`,
    options: number === 1 ? [LONG_OPTION, 'Drop them'] : ['Yes', 'No']
  }
}

const SEVEN = [
  decision('a', 0, 1),
  decision('a', 1, 2),
  decision('a', 2, 3),
  decision('b', 0, 4),
  decision('b', 1, 5),
  decision('c', 0, 6),
  decision('c', 1, 7)
]

function Dock({
  decisions,
  onSend,
  onShow
}: {
  decisions: readonly SessionDecision[]
  onSend?: () => void
  onShow?: (decision: SessionDecision, from: HTMLElement | null) => void
}): React.JSX.Element {
  const answers = useDecisionAnswers(SCOPE)
  return (
    <OverhedgeDecisionAnswersDock
      decisions={decisions}
      answers={answers}
      onChange={(id, answer) => setDecisionAnswer(SCOPE, id, answer)}
      onRemove={(id) => removeDecisionAnswer(SCOPE, id)}
      onSend={onSend}
      onShow={onShow}
    />
  )
}

function view(
  decisions: readonly SessionDecision[],
  handlers: {
    onSend?: () => void
    onShow?: (decision: SessionDecision, from: HTMLElement | null) => void
  } = {},
  transcript: React.ReactNode = null
) {
  const rendered = render(
    <TooltipProvider>
      <div>
        {transcript}
        <Dock decisions={decisions} {...handlers} />
      </div>
    </TooltipProvider>
  )
  const root = rendered.container
  return {
    root,
    button: () => root.querySelector<HTMLButtonElement>('[data-overhedge-decisions-button]'),
    dialog: () => root.querySelector<HTMLElement>('[role="dialog"]'),
    input: (id: string) =>
      root.querySelector<HTMLInputElement>(`[data-overhedge-answer-input="${id}"]`)
  }
}

/** The element, or a failed test when it is missing. */
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('expected element is missing')
  }
  return value
}

beforeEach(() => {
  localStorage.clear()
  resetDecisionAnswersForTests()
})
afterEach(cleanup)

describe('decisions dock above the composer', () => {
  it('keeps two decisions inline and folds three into one button', () => {
    const two = view(SEVEN.slice(0, 2))
    expect(two.root.querySelector('[data-overhedge-decision-bar]')).not.toBeNull()
    expect(two.button()).toBeNull()
    cleanup()
    const three = view(SEVEN.slice(0, 3))
    expect(three.root.querySelector('[data-overhedge-decision-bar]')).toBeNull()
    const button = three.button()
    expect(button?.tagName).toBe('BUTTON')
    expect(button?.getAttribute('aria-haspopup')).toBe('dialog')
    expect(button?.getAttribute('aria-expanded')).toBe('false')
    expect(button?.textContent).toContain('3 decisions · 0 answered')
  })

  it('opens the full list with quick answers, and keeps typed answers across closing', () => {
    const dock = view(SEVEN)
    fireEvent.click(must(dock.button()))
    expect(dock.button()?.getAttribute('aria-expanded')).toBe('true')
    expect(dock.dialog()?.querySelectorAll('[data-overhedge-answer-row]')).toHaveLength(7)
    expect(dock.dialog()?.querySelector('[data-overhedge-answer-options="a#0"]')).not.toBeNull()
    fireEvent.change(must(dock.input('b#1')), { target: { value: '100 per minute' } })
    fireEvent.click(must(dock.button()))
    expect(dock.dialog()).toBeNull()
    expect(dock.button()?.textContent).toContain('7 decisions · 1 answered')
    fireEvent.click(must(dock.button()))
    expect(dock.input('b#1')?.value).toBe('100 per minute')
  })

  it('picks a quick answer in the popover', () => {
    const dock = view(SEVEN)
    fireEvent.click(must(dock.button()))
    const chip = Array.from(
      dock.root.querySelectorAll<HTMLButtonElement>('[data-overhedge-answer-options="a#0"] button')
    ).find((item) => item.textContent === LONG_OPTION)
    fireEvent.click(must(chip))
    expect(dock.input('a#0')?.value).toBe(LONG_OPTION)
  })

  it('sends the answers and closes', () => {
    const onSend = vi.fn()
    setDecisionAnswer(SCOPE, 'a#1', 'Yes')
    const dock = view(SEVEN, { onSend })
    fireEvent.click(must(dock.button()))
    const send = Array.from(dock.root.querySelectorAll('button')).find(
      (item) => item.textContent === 'Send answers'
    )
    fireEvent.click(must(send))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(dock.dialog()).toBeNull()
    expect(dock.button()?.getAttribute('aria-expanded')).toBe('false')
  })

  it('sends answers picked on the cards from the folded bar, without opening the list', () => {
    const onSend = vi.fn()
    const empty = view(SEVEN, { onSend })
    expect(empty.root.querySelector('[data-overhedge-decisions-send]')).toBeNull()
    cleanup()
    setDecisionAnswer(SCOPE, 'a#0', 'Weekend window')
    const dock = view(SEVEN, { onSend })
    fireEvent.click(must(dock.root.querySelector('[data-overhedge-decisions-send]')))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(dock.dialog()).toBeNull()
  })

  it('closes on the arrow, then scrolls the transcript to the card from the button', async () => {
    const scrollIntoView = vi.fn()
    const card = (
      <div
        data-overhedge-decision="b#0"
        ref={(element) => {
          if (element) {
            element.scrollIntoView = scrollIntoView
          }
        }}
      />
    )
    const shown: (HTMLElement | null)[] = []
    const dock = view(
      SEVEN,
      {
        onShow: (decision, from) => {
          shown.push(from)
          void showDecisionInChat({
            from,
            decisionId: decision.id,
            messageId: decision.messageId,
            sessionId: 's1'
          })
        }
      },
      card
    )
    fireEvent.click(must(dock.button()))
    fireEvent.click(
      must(dock.root.querySelector<HTMLButtonElement>('[data-overhedge-decision-show="b#0"]'))
    )
    expect(dock.dialog()).toBeNull()
    expect(shown).toEqual([dock.button()])
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('wraps long questions and answers instead of cutting them off', () => {
    const inline = view([SEVEN[0], SEVEN[1]])
    const cutOff = (root: ParentNode): Element[] =>
      Array.from(root.querySelectorAll('.truncate, .text-ellipsis, [title]'))
    expect(cutOff(inline.root)).toEqual([])
    const question = Array.from(inline.root.querySelectorAll('span')).find(
      (item) => item.textContent === LONG_QUESTION
    )
    expect(question?.className).toContain('break-words')
    cleanup()
    const popover = view(SEVEN)
    fireEvent.click(must(popover.button()))
    expect(cutOff(must(popover.dialog()))).toEqual([])
  })
})
