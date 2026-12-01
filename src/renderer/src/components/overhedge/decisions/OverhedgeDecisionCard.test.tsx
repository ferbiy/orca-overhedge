// @vitest-environment happy-dom
import { useMemo } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const drafts = vi.hoisted(() => {
  const texts = new Map<string, string>()
  const listeners = new Set<() => void>()
  return { texts, listeners }
})

vi.mock('../../native-chat/drafts/native-chat-draft-views', () => ({
  readNativeChatDraftCache: (scope: string) => drafts.texts.get(scope) ?? '',
  writeNativeChatDraftCache: (scope: string, text: string) => {
    drafts.texts.set(scope, text)
    drafts.listeners.forEach((listener) => listener())
  }
}))
vi.mock('../../native-chat/drafts/native-chat-composer-draft-store', () => ({
  subscribeToNativeChatComposerDraft: (_scope: string, listener: () => void) => {
    drafts.listeners.add(listener)
    return () => drafts.listeners.delete(listener)
  }
}))

import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { withOverhedgeDecisions } from './decision-markdown-extension'
import { parseDecisions } from '../../../../../shared/overhedge-decisions/decision-grammar'
import { DecisionMessageScopeContext, type DecisionMessageScope } from './decision-message-context'

const SCOPE_KEY = 'test-draft-scope'
const CONTENT = [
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

const extension = withOverhedgeDecisions({
  remarkPlugins: [],
  sanitizeAttributes: {},
  components: {}
})

function Message({
  content,
  scoped,
  growing
}: {
  content: string
  scoped: boolean
  growing: boolean
}): React.JSX.Element {
  const scope = useMemo<DecisionMessageScope | null>(
    () =>
      scoped
        ? { messageId: 'm1', decisions: parseDecisions(content), draftScopeKey: SCOPE_KEY }
        : null,
    [content, scoped]
  )
  return (
    <DecisionMessageScopeContext.Provider value={scope}>
      <CommentMarkdown
        content={content}
        variant="document"
        extension={extension}
        growing={growing}
      />
    </DecisionMessageScopeContext.Provider>
  )
}

function renderMessage(content: string, scoped = true, growing = false) {
  return render(<Message content={content} scoped={scoped} growing={growing} />)
}

const chipNames = (root: HTMLElement): string[] =>
  Array.from(root.querySelectorAll('[data-overhedge-decision] button'), (button) =>
    String(button.textContent)
  )

beforeEach(() => {
  drafts.texts.clear()
})
afterEach(cleanup)

describe('decision cards', () => {
  it('draws each block as a numbered card with its answers and Other', () => {
    const view = renderMessage(CONTENT)
    const cards = view.container.querySelectorAll('[data-overhedge-decision]')
    expect(Array.from(cards, (card) => card.getAttribute('data-overhedge-decision'))).toEqual([
      'm1:1',
      'm1:2'
    ])
    expect(chipNames(view.container)).toEqual(['Drop now', 'Keep 30 days', 'Other…', 'Answer…'])
    // The question keeps its markdown; the options list is not drawn twice.
    expect(cards[0]?.querySelector('code')?.textContent).toBe('users_old')
    expect(cards[0]?.querySelector('ul')).toBeNull()
    expect(view.container.textContent).not.toContain('[!DECISION]')
  })

  it('numbers the cards the same when the text renders block by block', () => {
    const view = renderMessage(CONTENT, true, true)
    const cards = view.container.querySelectorAll('[data-overhedge-decision]')
    expect(Array.from(cards, (card) => card.getAttribute('data-overhedge-decision'))).toEqual([
      'm1:1',
      'm1:2'
    ])
  })

  it('writes the answer line into the draft, replacing it on a second pick, without sending', () => {
    const view = renderMessage(CONTENT)
    const chip = (name: string): HTMLElement => {
      const found = Array.from(view.container.querySelectorAll<HTMLElement>('button')).find(
        (button) => button.textContent === name
      )
      if (!found) {
        throw new Error(`no chip ${name}`)
      }
      return found
    }
    drafts.texts.set(SCOPE_KEY, 'Thanks!')
    act(() => fireEvent.click(chip('Drop now')))
    expect(drafts.texts.get(SCOPE_KEY)).toBe('Thanks!\n1. Drop now')
    expect(chip('Drop now').getAttribute('aria-pressed')).toBe('true')
    act(() => fireEvent.click(chip('Keep 30 days')))
    expect(drafts.texts.get(SCOPE_KEY)).toBe('Thanks!\n1. Keep 30 days')
    expect(chip('Drop now').getAttribute('aria-pressed')).toBe('false')
  })

  it('leaves blocks as plain quotes outside an assistant message scope', () => {
    const view = renderMessage(CONTENT, false)
    expect(view.container.querySelector('[data-overhedge-decision]')).toBeNull()
    expect(view.container.querySelectorAll('blockquote')).toHaveLength(2)
    expect(view.container.textContent).toContain('Keep 30 days')
  })

  it('leaves a malformed block as the quote it was written as', () => {
    const view = renderMessage('> [!DECISION]\n> - Yes\n> - No')
    expect(view.container.querySelector('[data-overhedge-decision]')).toBeNull()
    expect(view.container.querySelector('blockquote')?.textContent).toContain('[!DECISION]')
  })

  it('leaves a message without decisions unchanged', () => {
    const plain = renderMessage('Hello\n\n> a quote').container.innerHTML
    cleanup()
    const upstream = render(<CommentMarkdown content={'Hello\n\n> a quote'} variant="document" />)
    expect(plain).toBe(upstream.container.innerHTML)
  })
})
