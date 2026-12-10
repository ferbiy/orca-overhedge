// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { focusDecisionAnswer } from './decision-pane-dom'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

function pane(): { card: HTMLElement; root: HTMLElement } {
  const root = document.createElement('div')
  const card = document.createElement('button')
  root.append(card)
  document.body.append(root)
  return { card, root }
}

function answerInput(id: string): HTMLInputElement {
  const input = document.createElement('input')
  input.setAttribute('data-overhedge-answer-input', id)
  return input
}

describe('focusDecisionAnswer', () => {
  it('focuses the row in the inline panel', () => {
    const { card, root } = pane()
    const input = answerInput('a#0')
    root.append(input)
    focusDecisionAnswer(card, 'a#0')
    vi.advanceTimersByTime(50)
    expect(document.activeElement).toBe(input)
  })

  it('opens the folded popover and focuses the row there ("Other…" with three or more)', () => {
    const { card, root } = pane()
    const button = document.createElement('button')
    button.setAttribute('data-overhedge-decisions-button', '')
    const onClick = vi.fn(() => {
      // Like the real popover: portaled to the body a frame later.
      requestAnimationFrame(() => {
        const popover = document.createElement('div')
        popover.setAttribute('data-overhedge-decisions-popover', '')
        popover.append(answerInput('b#2'))
        document.body.append(popover)
      })
    })
    button.addEventListener('click', onClick)
    root.append(button)
    focusDecisionAnswer(card, 'b#2')
    vi.advanceTimersByTime(200)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(document.activeElement?.getAttribute('data-overhedge-answer-input')).toBe('b#2')
  })

  it('does nothing when there is neither a row nor a folded button', () => {
    const { card } = pane()
    focusDecisionAnswer(card, 'c#0')
    vi.advanceTimersByTime(200)
    expect(document.activeElement).toBe(document.body)
  })
})
