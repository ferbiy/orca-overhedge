// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import {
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
