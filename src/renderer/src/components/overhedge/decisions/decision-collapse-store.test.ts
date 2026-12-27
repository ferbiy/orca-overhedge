// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import {
  CARD_FOLDS_MAX,
  COLLAPSED_CHATS_MAX,
  collapseDecisions,
  expandDecisions,
  readDecisionCardFold,
  readDecisionsCollapse,
  resetDecisionsCollapseForTests,
  setDecisionCardFold,
  unseenDecisionIds
} from './decision-collapse-store'

afterEach(() => {
  resetDecisionsCollapseForTests()
  window.localStorage.clear()
})

it('keeps a folded chat folded across a reload, and only later decisions count as new', () => {
  collapseDecisions('chat-1', ['m1#0', 'm1#1'])
  // A reload: memory is gone, only localStorage remains.
  resetDecisionsCollapseForTests()
  const folded = readDecisionsCollapse('chat-1')
  expect(folded.collapsed).toBe(true)
  expect(unseenDecisionIds(folded, ['m1#0', 'm1#1', 'm2#0'])).toEqual(['m2#0'])
  expect(readDecisionsCollapse('chat-2').collapsed).toBe(false)

  expandDecisions('chat-1')
  resetDecisionsCollapseForTests()
  const open = readDecisionsCollapse('chat-1')
  expect(open.collapsed).toBe(false)
  expect(unseenDecisionIds(open, ['m2#0'])).toEqual([])
})

it('reads a damaged saved value as open', () => {
  window.localStorage.setItem('overhedge.decisionsCollapsed.chat-1', '{oops')
  window.localStorage.setItem('overhedge.decisionsCollapsed.chat-2', '{"a":1}')
  expect(readDecisionsCollapse('chat-1').collapsed).toBe(false)
  expect(readDecisionsCollapse('chat-2').collapsed).toBe(false)
})

it('shows nothing as new after a reload, however many decisions were open at the fold', () => {
  const open = Array.from({ length: 250 }, (_, index) => `m${index}#0`)
  collapseDecisions('chat-1', open)
  resetDecisionsCollapseForTests()
  expect(unseenDecisionIds(readDecisionsCollapse('chat-1'), open)).toEqual([])
})

it('keeps saved folds bounded: folding one more chat forgets the one folded longest ago', () => {
  for (let chat = 0; chat <= COLLAPSED_CHATS_MAX; chat++) {
    collapseDecisions(`chat-${chat}`, ['m#0'])
  }
  // Folding chat-1 again makes it the newest, so it outlives chat-2.
  collapseDecisions('chat-1', ['m#0'])
  collapseDecisions('chat-extra', ['m#0'])
  const saved = Object.keys(window.localStorage).filter((key) =>
    key.startsWith('overhedge.decisionsCollapsed.')
  )
  expect(saved).toHaveLength(COLLAPSED_CHATS_MAX)
  resetDecisionsCollapseForTests()
  expect(readDecisionsCollapse('chat-0').collapsed).toBe(false)
  expect(readDecisionsCollapse('chat-2').collapsed).toBe(false)
  expect(readDecisionsCollapse('chat-1').collapsed).toBe(true)
  expect(readDecisionsCollapse('chat-extra').collapsed).toBe(true)
})

it('keeps a card fold chosen by hand across a reload, per decision and bounded', () => {
  setDecisionCardFold('chat-1', 'm1#0', 'folded', 'open')
  setDecisionCardFold('chat-1', 'm1#1', 'open', 'folded')
  resetDecisionsCollapseForTests()
  expect(readDecisionCardFold('chat-1', 'm1#0')).toBe('folded')
  expect(readDecisionCardFold('chat-1', 'm1#1')).toBe('open')
  expect(readDecisionCardFold('chat-2', 'm1#0')).toBeNull()
  // The panel's own fold is another kind: a folded card never folds it.
  expect(readDecisionsCollapse('chat-1').collapsed).toBe(false)

  // Back to its default: nothing is kept.
  setDecisionCardFold('chat-1', 'm1#0', 'open', 'open')
  resetDecisionsCollapseForTests()
  expect(readDecisionCardFold('chat-1', 'm1#0')).toBeNull()

  for (let index = 0; index < CARD_FOLDS_MAX; index++) {
    setDecisionCardFold('chat-3', `m${index}#0`, 'folded', 'open')
  }
  resetDecisionsCollapseForTests()
  expect(readDecisionCardFold('chat-1', 'm1#1')).toBeNull()
  expect(readDecisionCardFold('chat-3', 'm0#0')).toBe('folded')
  const saved = Object.keys(window.localStorage).filter((key) =>
    key.startsWith('overhedge.decisionCardFold.')
  )
  expect(saved).toHaveLength(CARD_FOLDS_MAX)
})
