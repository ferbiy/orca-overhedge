// @vitest-environment happy-dom
// The arrow "did nothing" while a turn ran: the card was already mounted near the end, so the
// arrow scrolled to it directly, but a programmatic scroll never ends the transcript's
// follow-the-end mode, and the running turn's next growth pinned the view back to the bottom.
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  NativeChatTranscriptScrollContext,
  type NativeChatToolRunScroll
} from '../../native-chat/viewport/scroll/native-chat-transcript-scroll-context'
import { useBotLinkItemTarget } from '@/lib/agent-session/open/bot-link-item-target'
import { resetDecisionAnswersForTests } from './decision-answers-store'
import { showDecisionInChat, type ShowDecisionDeps } from './decision-show'
import { OverhedgeDecisionCard } from './OverhedgeDecisionCard'

const deps: ShowDecisionDeps = {
  now: () => 0,
  nextFrame: () => {},
  notFound: () => {}
}

/** A stand-in for the transcript's follow policy: following until the reader leaves the end, and
 *  a running turn's growth pins a following view back to the bottom. */
function followingTranscript(): {
  scroll: NativeChatToolRunScroll
  readerLeavesEnd: ReturnType<typeof vi.fn>
  turnGrows: () => 'pinned to end' | 'left alone'
} {
  let following = true
  const readerLeavesEnd = vi.fn(() => {
    following = false
  })
  return {
    scroll: {
      canAdjustToolRunScroll: () => !following,
      adjustToolRunScroll: () => {},
      readerLeavesEnd
    },
    readerLeavesEnd,
    turnGrows: () => (following ? 'pinned to end' : 'left alone')
  }
}

function Card({ id }: { id: string }): React.JSX.Element {
  return (
    <TooltipProvider>
      <OverhedgeDecisionCard
        decisionId={id}
        number={1}
        question="Ship it?"
        questionText="Ship it?"
        options={['Yes', 'No']}
        draftScopeKey="follow-test"
      />
    </TooltipProvider>
  )
}

type ScrollIntoView = (arg?: boolean | ScrollIntoViewOptions) => void
let scrollIntoView: ReturnType<typeof vi.fn<ScrollIntoView>>
const originalScrollIntoView = Element.prototype.scrollIntoView

beforeEach(() => {
  resetDecisionAnswersForTests()
  useBotLinkItemTarget.setState({ target: null, prompt: null })
  scrollIntoView = vi.fn<ScrollIntoView>()
  Element.prototype.scrollIntoView = scrollIntoView
})
afterEach(() => {
  cleanup()
  Element.prototype.scrollIntoView = originalScrollIntoView
})

describe('Show where this was asked, while the transcript follows a running turn', () => {
  it('stops following the end before scrolling to a mounted card', async () => {
    const transcript = followingTranscript()
    const view = render(
      <div>
        <NativeChatTranscriptScrollContext.Provider value={transcript.scroll}>
          <Card id="m1#0" />
          <Card id="m1#1" />
          <Card id="m1#2" />
        </NativeChatTranscriptScrollContext.Provider>
        <section data-testid="panel" />
      </div>
    )
    const result = await showDecisionInChat(
      {
        from: view.getByTestId('panel'),
        decisionId: 'm1#1',
        messageId: 'm1',
        sessionId: 's1'
      },
      deps
    )
    expect(result).toBe('shown')
    expect(transcript.readerLeavesEnd).toHaveBeenCalledTimes(1)
    expect(transcript.readerLeavesEnd.mock.invocationCallOrder[0]).toBeLessThan(
      scrollIntoView.mock.invocationCallOrder[0]
    )
    expect(scrollIntoView.mock.contexts[0]).toBe(
      view.container.querySelector('[data-overhedge-decision="m1#1"]')
    )
    // The running turn appends: the view stays on the card.
    expect(transcript.turnGrows()).toBe('left alone')
  })

  it('leaves following alone for cards outside a transcript (fixtures, previews)', async () => {
    const view = render(
      <div>
        <Card id="m2#0" />
        <section data-testid="panel" />
      </div>
    )
    expect(
      await showDecisionInChat(
        { from: view.getByTestId('panel'), decisionId: 'm2#0', messageId: 'm2', sessionId: 's1' },
        deps
      )
    ).toBe('shown')
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })
})
