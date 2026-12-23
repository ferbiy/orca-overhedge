// @vitest-environment happy-dom
// The arrow needed several presses: it used the browser's smooth scroll, which the transcript's next
// scroll write cancels. Inside a transcript the card must be scrolled by the transcript's own jump.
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

function transcriptScroll() {
  const scrollMessageToTop = vi.fn<NonNullable<NativeChatToolRunScroll['scrollMessageToTop']>>()
  const scroll: NativeChatToolRunScroll = {
    canAdjustToolRunScroll: () => true,
    adjustToolRunScroll: () => {},
    readerLeavesEnd: () => {},
    scrollMessageToTop
  }
  return { scroll, scrollMessageToTop }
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

describe('Show where this was asked', () => {
  it("scrolls a mounted card by its transcript row, with the transcript's own jump", async () => {
    const transcript = transcriptScroll()
    const view = render(
      <div>
        <NativeChatTranscriptScrollContext.Provider value={transcript.scroll}>
          <div data-native-chat-window="">
            <div data-index="7" data-testid="row">
              <Card id="m1#0" />
              <Card id="m1#1" />
            </div>
          </div>
        </NativeChatTranscriptScrollContext.Provider>
        <section data-testid="panel" />
      </div>
    )
    const result = await showDecisionInChat(
      { from: view.getByTestId('panel'), decisionId: 'm1#1', messageId: 'm1', sessionId: 's1' },
      deps
    )
    expect(result).toBe('shown')
    expect(transcript.scrollMessageToTop).toHaveBeenCalledTimes(1)
    expect(transcript.scrollMessageToTop.mock.calls[0]?.[0]).toBe(view.getByTestId('row'))
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('uses the browser scroll for a card outside a transcript (fixtures, previews)', async () => {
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
