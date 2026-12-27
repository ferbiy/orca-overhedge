// @vitest-environment happy-dom
import { useMemo } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { parseDecisions } from '../../../../../shared/overhedge-decisions/decision-grammar'
import {
  decisionAnswersBlock,
  openSessionDecisions
} from '../../../../../shared/overhedge-decisions/decision-session'
import { withOverhedgeDecisions } from './decision-markdown-extension'
import { DecisionMessageScopeContext, type DecisionMessageScope } from './decision-message-context'
import { publishOpenDecisions, resetOpenDecisionsForTests } from './decision-session-store'
import {
  markDecisionAnswersSent,
  pruneSentDecisionIds,
  readDecisionAnswers,
  resetDecisionAnswersForTests
} from './decision-answers-store'

const SCOPE_KEY = 'test-chat-scope'
const A = [
  'Migration is ready.',
  '',
  '> [!DECISION]',
  '> Drop the old `users_old` table now?',
  '> - Drop now',
  '> - Keep 30 days',
  '',
  'Some words between.',
  '',
  '> [!DECISION]',
  '> What should the new service be called?'
].join('\n')
const B = '> [!DECISION]\n> Publish the report now?\n> - Publish now\n> - Wait'

const extension = withOverhedgeDecisions({
  remarkPlugins: [],
  sanitizeAttributes: {},
  components: {}
})

function agent(id: string, text: string): NativeChatMessage {
  return {
    id,
    role: 'assistant',
    blocks: [{ type: 'text', text }],
    timestamp: null,
    source: 'transcript'
  }
}
const words = (message: NativeChatMessage): string =>
  message.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('\n')

/** Publishes the chat's open decisions as the composer does. */
function publish(messages: readonly NativeChatMessage[]): void {
  act(() => publishOpenDecisions(SCOPE_KEY, openSessionDecisions(messages, words)))
}

function Message({
  id,
  content,
  scoped = true,
  growing = false
}: {
  id: string
  content: string
  scoped?: boolean
  growing?: boolean
}): React.JSX.Element {
  const scope = useMemo<DecisionMessageScope | null>(
    () =>
      scoped
        ? { messageId: id, decisions: parseDecisions(content), draftScopeKey: SCOPE_KEY }
        : null,
    [content, id, scoped]
  )
  return (
    <DecisionMessageScopeContext.Provider value={scope}>
      <TooltipProvider>
        <CommentMarkdown
          content={content}
          variant="document"
          extension={extension}
          growing={growing}
        />
      </TooltipProvider>
    </DecisionMessageScopeContext.Provider>
  )
}

const cards = (root: HTMLElement): string[] =>
  Array.from(root.querySelectorAll('[data-overhedge-decision]'), (card) => {
    const badge = card.querySelector('[aria-hidden]')?.textContent ?? ''
    return `${card.getAttribute('data-overhedge-decision')}=${badge}`
  })

function button(root: HTMLElement, card: string, name: string): HTMLElement {
  const found = Array.from(
    root.querySelectorAll<HTMLElement>(`[data-overhedge-decision="${card}"] button`)
  ).find((item) => item.textContent === name)
  if (!found) {
    throw new Error(`no button ${name} on ${card}`)
  }
  return found
}

beforeEach(() => {
  resetOpenDecisionsForTests()
  resetDecisionAnswersForTests()
})
afterEach(cleanup)

describe('decision cards', () => {
  it('numbers cards across messages and keys each by its stable id', () => {
    publish([agent('a', A), agent('b', B)])
    const view = render(
      <>
        <Message id="a" content={A} />
        <Message id="b" content={B} />
      </>
    )
    expect(cards(view.container)).toEqual(['a#0=1', 'a#1=2', 'b#0=3'])
  })

  it('keeps three distinct answers when A asks 1 and 2 and B asks its own first question', () => {
    const messages = [agent('a', A), agent('b', B)]
    publish(messages)
    const view = render(
      <>
        <Message id="a" content={A} />
        <Message id="b" content={B} />
      </>
    )
    act(() => fireEvent.click(button(view.container, 'a#0', 'Keep 30 days')))
    act(() => fireEvent.click(button(view.container, 'b#0', 'Publish now')))
    // "Answer…" on a#1 opens a field in its card; nothing is recorded until something is typed.
    act(() => fireEvent.click(button(view.container, 'a#1', 'Answer…')))
    const answers = readDecisionAnswers(SCOPE_KEY)
    expect([...answers.entries()]).toEqual([
      ['a#0', 'Keep 30 days'],
      ['b#0', 'Publish now']
    ])
    expect(button(view.container, 'a#0', 'Keep 30 days').getAttribute('aria-pressed')).toBe('true')
    expect(button(view.container, 'b#0', 'Publish now').getAttribute('aria-pressed')).toBe('true')
    const block = decisionAnswersBlock(
      openSessionDecisions(messages, words),
      new Map([...answers, ['a#1', 'billing-api']])
    )
    expect(block.split('\n\n> ')).toHaveLength(3)
    expect(block).toContain('Keep 30 days')
    expect(block).toContain('billing-api')
    expect(block).toContain('Publish now')
  })

  it('replaces an answer on a second pick for the same decision', () => {
    publish([agent('a', A)])
    const view = render(<Message id="a" content={A} />)
    act(() => fireEvent.click(button(view.container, 'a#0', 'Drop now')))
    act(() => fireEvent.click(button(view.container, 'a#0', 'Keep 30 days')))
    expect(readDecisionAnswers(SCOPE_KEY).get('a#0')).toBe('Keep 30 days')
    expect(button(view.container, 'a#0', 'Drop now').getAttribute('aria-pressed')).toBe('false')
  })

  it('numbers the same when the text renders block by block', () => {
    publish([agent('a', A)])
    const view = render(<Message id="a" content={A} growing />)
    expect(cards(view.container)).toEqual(['a#0=1', 'a#1=2'])
  })

  it('draws a decision that is no longer open read-only, without a number', () => {
    publish([])
    const view = render(<Message id="a" content={A} />)
    expect(cards(view.container)).toEqual(['a#0=', 'a#1='])
    expect(button(view.container, 'a#0', 'Drop now').hasAttribute('disabled')).toBe(true)
    expect(view.container.textContent).not.toContain('Other…')
  })

  it('shows a queued answer on its card until the message is delivered', () => {
    publish([agent('a', A)])
    const view = render(<Message id="a" content={A} />)
    act(() => {
      markDecisionAnswersSent(
        SCOPE_KEY,
        new Map([
          ['a#0', 'Keep 30 days'],
          ['a#1', 'billing-api']
        ]),
        true
      )
    })
    publish([])
    const queued = (id: string): Element | null =>
      view.container.querySelector(
        `[data-overhedge-decision="${id}"][data-overhedge-decision-queued]`
      )
    expect(queued('a#0')).not.toBeNull()
    expect(button(view.container, 'a#0', 'Keep 30 days').getAttribute('aria-pressed')).toBe('true')
    expect(button(view.container, 'a#0', 'Keep 30 days').hasAttribute('disabled')).toBe(true)
    expect(queued('a#0')?.textContent).toContain(
      'Answer queued. It goes when the current turn ends.'
    )
    expect(queued('a#1')?.textContent).toContain('Answer queued: "billing-api".')
    act(() => pruneSentDecisionIds(SCOPE_KEY, new Set()))
    expect(view.container.querySelector('[data-overhedge-decision-queued]')).toBeNull()
    expect(button(view.container, 'a#0', 'Keep 30 days').getAttribute('aria-pressed')).toBe('false')
  })

  it('does not mark an answer sent at once as queued', () => {
    publish([agent('a', A)])
    const view = render(<Message id="a" content={A} />)
    act(() => markDecisionAnswersSent(SCOPE_KEY, new Map([['a#0', 'Drop now']])))
    publish([])
    expect(view.container.querySelector('[data-overhedge-decision-queued]')).toBeNull()
  })

  it('leaves blocks as plain quotes outside an assistant message scope', () => {
    const view = render(<Message id="a" content={A} scoped={false} />)
    expect(view.container.querySelector('[data-overhedge-decision]')).toBeNull()
    expect(view.container.querySelectorAll('blockquote')).toHaveLength(2)
  })

  it('leaves a malformed block as the quote it was written as', () => {
    const view = render(<Message id="a" content={'> [!DECISION]\n> - Yes\n> - No'} />)
    expect(view.container.querySelector('[data-overhedge-decision]')).toBeNull()
    expect(view.container.querySelector('blockquote')?.textContent).toContain('[!DECISION]')
  })

  it('leaves a message without decisions unchanged', () => {
    const plain = render(<Message id="a" content={'Hello\n\n> a quote'} />).container.innerHTML
    cleanup()
    const upstream = render(<CommentMarkdown content={'Hello\n\n> a quote'} variant="document" />)
    expect(plain).toBe(upstream.container.innerHTML)
  })

  it('turns Other… into a field in the card, keeps the typed answer there, and a chip replaces it', () => {
    publish([agent('b', B)])
    const view = render(<Message id="b" content={B} />)
    const field = (): HTMLInputElement | null =>
      view.container.querySelector<HTMLInputElement>('[data-overhedge-card-answer-input="b#0"]')
    expect(field()).toBeNull()
    fireEvent.click(button(view.container, 'b#0', 'Other…'))
    const input = field()
    expect(input).not.toBeNull()
    expect(document.activeElement).toBe(input)
    if (input) {
      fireEvent.change(input, { target: { value: 'Tomorrow morning' } })
      fireEvent.blur(input)
    }
    expect(readDecisionAnswers(SCOPE_KEY).get('b#0')).toBe('Tomorrow morning')
    // Still shown in the card after leaving the field.
    expect(field()?.value).toBe('Tomorrow morning')
    fireEvent.click(button(view.container, 'b#0', 'Publish now'))
    expect(readDecisionAnswers(SCOPE_KEY).get('b#0')).toBe('Publish now')
    expect(field()).toBeNull()
  })
})
