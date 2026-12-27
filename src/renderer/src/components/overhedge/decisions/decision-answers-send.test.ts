import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionDecision } from '../../../../../shared/overhedge-decisions/decision-session'
import {
  nativeChatAnswerSendIntent,
  nativeChatSendFollowUp
} from '../../../../../shared/native-chat/input/composer/native-chat-follow-up-behavior'
import {
  structuredAgentSessionQueueRequest,
  type StructuredAgentSessionQueueDelivery
} from '../../native-chat/queue/structured-agent-session-queue-request'
import type { StructuredAgentSessionSendRequest } from '@/lib/agent-session/messaging/structured-delivery/structured-agent-session-send-slot'
import { sendDecisionAnswersAlone, withDecisionAnswersSend } from './decision-answers-send'
import {
  pruneSentDecisionIds,
  readDecisionAnswers,
  readQueuedDecisionAnswers,
  readSentDecisionIds,
  resetDecisionAnswersForTests,
  setDecisionAnswer
} from './decision-answers-store'

const SCOPE = 'send-test'
const OPEN: SessionDecision[] = [
  { id: 'a#0', messageId: 'a', index: 0, number: 1, question: 'Drop it?', options: [] },
  { id: 'b#0', messageId: 'b', index: 0, number: 2, question: 'Publish?', options: [] }
]

beforeEach(() => {
  resetDecisionAnswersForTests()
})

describe('withDecisionAnswersSend', () => {
  it('sends the typed text untouched when nothing is answered', () => {
    const send = vi.fn(() => true as const)
    withDecisionAnswersSend(send, SCOPE, () => OPEN)('Hello', [])
    expect(send).toHaveBeenCalledWith('Hello', [], undefined)
  })

  it('puts the answers before the typed text and drops them once admitted', () => {
    setDecisionAnswer(SCOPE, 'a#0', 'Yes')
    setDecisionAnswer(SCOPE, 'b#0', 'Later')
    const send = vi.fn(() => 'queued' as const)
    const request = { alternate: true as const }
    withDecisionAnswersSend(send, SCOPE, () => OPEN)('Thanks', [], request)
    expect(send).toHaveBeenCalledWith(
      '> Drop it?\n\nYes\n\n> Publish?\n\nLater\n\nThanks',
      [],
      request
    )
    expect(readDecisionAnswers(SCOPE).size).toBe(0)
    expect([...readSentDecisionIds(SCOPE)]).toEqual(['a#0', 'b#0'])
    expect([...readQueuedDecisionAnswers(SCOPE)]).toEqual([
      ['a#0', 'Yes'],
      ['b#0', 'Later']
    ])
  })

  it('keeps the answers when the host refuses the message', async () => {
    setDecisionAnswer(SCOPE, 'a#0', 'Yes')
    const send = vi.fn(() => Promise.resolve(false))
    await withDecisionAnswersSend(send, SCOPE, () => OPEN)('', [])
    expect(send).toHaveBeenCalledWith('> Drop it?\n\nYes', [], undefined)
    expect(readDecisionAnswers(SCOPE).get('a#0')).toBe('Yes')
    expect(readSentDecisionIds(SCOPE).size).toBe(0)
  })

  it('sends a slash command as typed', () => {
    setDecisionAnswer(SCOPE, 'a#0', 'Yes')
    const send = vi.fn(() => true as const)
    withDecisionAnswersSend(send, SCOPE, () => OPEN)('/compact', [])
    expect(send).toHaveBeenCalledWith('/compact', [], undefined)
    expect(readDecisionAnswers(SCOPE).get('a#0')).toBe('Yes')
  })

  it('leaves out an answer to a decision that is no longer open', () => {
    setDecisionAnswer(SCOPE, 'old#0', 'Stale')
    const send = vi.fn(() => true as const)
    withDecisionAnswersSend(send, SCOPE, () => OPEN)('Hi', [])
    expect(send).toHaveBeenCalledWith('Hi', [], undefined)
  })
})

/** A chat host as upstream's structured send decides it: the follow-up setting reads Queue (the
 *  default), and a send while the agent works is held as a queued card unless it takes the
 *  alternate, which steers into the running turn. */
function fakeHost(isWorking: boolean) {
  const queue: StructuredAgentSessionQueueDelivery = {
    capability: 'supported',
    followUpsQueue: true,
    isWorking,
    stopping: false,
    session: { queuedMessages: [] },
    prompts: []
  }
  const delivered: { text: string; delivery: 'queue-if-active' | undefined }[] = []
  const send = vi.fn(
    (
      text: string,
      _attachments: readonly unknown[],
      request?: StructuredAgentSessionSendRequest
    ) => {
      const delivery = structuredAgentSessionQueueRequest(queue, request?.alternate)
      delivered.push({ text, delivery })
      return delivery && isWorking ? ('queued' as const) : true
    }
  )
  const sendFollowUp = isWorking
    ? nativeChatSendFollowUp((alternate) =>
        Boolean(structuredAgentSessionQueueRequest(queue, alternate))
      )
    : undefined
  return { send, delivered, sendFollowUp }
}

describe('Send answers', () => {
  it('reproduces the bug: the old answer intent steered into a busy turn', () => {
    const host = fakeHost(true)
    host.send('> Drop it?\n\nYes', [], {
      ...nativeChatAnswerSendIntent(host.sendFollowUp),
      callerKeepsText: true
    })
    expect(host.delivered[0]?.delivery).toBeUndefined()
  })

  it('queues the answers as a normal queued message while the agent works', () => {
    setDecisionAnswer(SCOPE, 'a#0', 'Yes')
    setDecisionAnswer(SCOPE, 'b#0', 'Later')
    const host = fakeHost(true)
    const admission = sendDecisionAnswersAlone(
      withDecisionAnswersSend(host.send, SCOPE, () => OPEN)
    )
    expect(admission).toBe('queued')
    expect(host.send).toHaveBeenCalledWith('> Drop it?\n\nYes\n\n> Publish?\n\nLater', [], {
      callerKeepsText: true
    })
    expect(host.delivered).toEqual([
      { text: '> Drop it?\n\nYes\n\n> Publish?\n\nLater', delivery: 'queue-if-active' }
    ])
    // The panel clears; the cards show the answers as queued until the message is delivered.
    expect(readDecisionAnswers(SCOPE).size).toBe(0)
    expect([...readQueuedDecisionAnswers(SCOPE)]).toEqual([
      ['a#0', 'Yes'],
      ['b#0', 'Later']
    ])
    // Delivered: the person's message resets the chat's decisions, and the queued state goes.
    pruneSentDecisionIds(SCOPE, new Set())
    expect(readQueuedDecisionAnswers(SCOPE).size).toBe(0)
    expect(readSentDecisionIds(SCOPE).size).toBe(0)
  })

  it('sends at once in an idle chat, with nothing marked queued', () => {
    setDecisionAnswer(SCOPE, 'a#0', 'Yes')
    const host = fakeHost(false)
    const admission = sendDecisionAnswersAlone(
      withDecisionAnswersSend(host.send, SCOPE, () => OPEN)
    )
    expect(admission).toBe(true)
    // The same plain send: it asks to queue only if a turn is running, and none is.
    expect(host.delivered).toEqual([{ text: '> Drop it?\n\nYes', delivery: 'queue-if-active' }])
    expect(readDecisionAnswers(SCOPE).size).toBe(0)
    expect([...readSentDecisionIds(SCOPE)]).toEqual(['a#0'])
    expect(readQueuedDecisionAnswers(SCOPE).size).toBe(0)
  })
})
