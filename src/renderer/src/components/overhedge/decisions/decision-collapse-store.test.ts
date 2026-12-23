// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import {
  COLLAPSED_CHATS_MAX,
  collapseDecisions,
  expandDecisions,
  readDecisionsCollapse,
  resetDecisionsCollapseForTests,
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
