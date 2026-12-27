// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type {
  UpdateNoticeRun,
  UpdateNoticeTool
} from '../../../../shared/update-notices/update-notice-contract'

const TOOL: UpdateNoticeTool = {
  id: 'acme-tools',
  name: 'Acme Tools',
  installed: '1',
  available: '2',
  updateAvailable: true,
  important: true,
  notes: '',
  run: null
}
const RUN: UpdateNoticeRun = {
  runId: 'r',
  version: '2',
  startedAt: 0,
  outcome: 'running',
  exitCode: null,
  progress: null,
  manualSteps: [],
  terminal: null
}

beforeEach(() => window.localStorage.clear())

/** A window that has just started, with what an earlier one left in storage. */
async function openWindow() {
  vi.resetModules()
  const cards = await import('./update-notice-cards')
  const { result } = renderHook(() => cards.useUpdateCards())
  return {
    dismiss: (key: string, tool: UpdateNoticeTool) => act(() => cards.dismissUpdateCard(key, tool)),
    shown: (key: string, tool: UpdateNoticeTool) =>
      cards.updateCardShown(key, tool, result.current, true)
  }
}

it('opens by itself only for an important update', async () => {
  const { shown } = await openWindow()
  expect(shown('local/acme-tools', TOOL)).toBe(true)
  expect(shown('local/acme-tools', { ...TOOL, important: false })).toBe(false)
  expect(shown('local/acme-tools', { ...TOOL, updateAvailable: false })).toBe(false)
})

it('stays dismissed for that version and host after a restart, and returns for the next', async () => {
  const first = await openWindow()
  first.dismiss('local/acme-tools', TOOL)
  const next = await openWindow()
  expect(next.shown('local/acme-tools', TOOL)).toBe(false)
  expect(next.shown('local/acme-tools', { ...TOOL, available: '3' })).toBe(true)
  expect(next.shown('environment:e/acme-tools', TOOL)).toBe(true)
})

it('closing a running update does not hide how it ends', async () => {
  const { dismiss, shown } = await openWindow()
  dismiss('local/acme-tools', { ...TOOL, run: RUN })
  expect(shown('local/acme-tools', { ...TOOL, run: RUN })).toBe(false)
  expect(shown('local/acme-tools', { ...TOOL, run: { ...RUN, outcome: 'failed' } })).toBe(true)
})
