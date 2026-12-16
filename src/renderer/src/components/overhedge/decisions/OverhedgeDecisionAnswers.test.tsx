// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionDecision } from '../../../../../shared/overhedge-decisions/decision-session'
import { TooltipProvider } from '@/components/ui/tooltip'
import { OverhedgeDecisionAnswersView } from './OverhedgeDecisionAnswers'

const OPEN: SessionDecision[] = [
  { id: 'a#0', messageId: 'a', index: 0, number: 1, question: 'Drop it?', options: ['Yes'] },
  { id: 'a#1', messageId: 'a', index: 1, number: 2, question: 'Rename it?', options: [] },
  { id: 'b#0', messageId: 'b', index: 0, number: 3, question: 'Publish?', options: ['Now'] }
]

afterEach(cleanup)

function view(answers: Record<string, string>) {
  const handlers = { onChange: vi.fn(), onRemove: vi.fn(), onSend: vi.fn(), onShow: vi.fn() }
  const rendered = render(
    <TooltipProvider>
      <OverhedgeDecisionAnswersView
        decisions={OPEN}
        answers={new Map(Object.entries(answers))}
        {...handlers}
      />
    </TooltipProvider>
  )
  return { ...handlers, root: rendered.container }
}

const input = (root: HTMLElement, id: string): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>(`[data-overhedge-answer-input="${id}"]`)
  if (!found) {
    throw new Error(`no input ${id}`)
  }
  return found
}

describe('decision answers panel', () => {
  it('lists every open decision with its number and answer, and counts the answered ones', () => {
    const { root } = view({ 'a#0': 'Yes', 'b#0': 'Now' })
    expect(
      Array.from(root.querySelectorAll('[data-overhedge-answer-row]'), (row) =>
        row.getAttribute('data-overhedge-answer-row')
      )
    ).toEqual(['a#0', 'a#1', 'b#0'])
    expect(input(root, 'a#0').value).toBe('Yes')
    expect(input(root, 'a#1').value).toBe('')
    expect(root.textContent).toContain('2 of 3 answered')
  })

  it('edits and removes an answer by its decision id', () => {
    const { root, onChange, onRemove } = view({ 'a#0': 'Yes' })
    fireEvent.change(input(root, 'a#1'), { target: { value: 'billing-api' } })
    expect(onChange).toHaveBeenCalledWith('a#1', 'billing-api')
    const remove = root.querySelector<HTMLElement>(
      '[data-overhedge-answer-row="a#0"] button[aria-label^="Remove"]'
    )
    remove?.click()
    expect(onRemove).toHaveBeenCalledWith('a#0')
  })

  it('offers Send answers only once something is answered', () => {
    expect(view({}).root.textContent).not.toContain('Send answers')
    cleanup()
    const { root, onSend } = view({ 'b#0': 'Now' })
    Array.from(root.querySelectorAll('button'))
      .find((b) => b.textContent === 'Send answers')
      ?.click()
    expect(onSend).toHaveBeenCalledTimes(1)
  })

  it('shows where a decision was asked through a labelled arrow button', () => {
    const { root, onShow } = view({})
    const arrow = root.querySelector<HTMLButtonElement>('[data-overhedge-decision-show="b#0"]')
    expect(arrow?.tagName).toBe('BUTTON')
    expect(arrow?.getAttribute('aria-label')).toBe('Show where decision 3 was asked')
    arrow?.click()
    expect(onShow).toHaveBeenCalledWith(OPEN[2], expect.any(HTMLElement))
  })
})
