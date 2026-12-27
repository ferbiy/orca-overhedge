// Which update cards this window shows. Dismissals are kept per tool, host and `available` version.
import { useSyncExternalStore } from 'react'
import type {
  UpdateNoticeRun,
  UpdateNoticeTool
} from '../../../../shared/update-notices/update-notice-contract'

const DISMISSED_KEY = 'overhedge.updateNotices.dismissed'
/** This computer's own Overhedge build, whose dismissal its card keeps itself. */
export const SELF_UPDATE_CARD = 'self'

export type UpdateCardsState = {
  opened: ReadonlySet<string>
  dismissed: Readonly<Record<string, string>>
  /** Closed in this window as `runId:outcome`, so the end of a run shows its card again. */
  hiddenRuns: ReadonlySet<string>
}

function readDismissed(): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? '{}')
    return saved && typeof saved === 'object'
      ? Object.fromEntries(
          Object.entries(saved).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string'
          )
        )
      : {}
  } catch {
    return {}
  }
}

let state: UpdateCardsState | null = null
const listeners = new Set<() => void>()

function read(): UpdateCardsState {
  state ??= { opened: new Set(), dismissed: readDismissed(), hiddenRuns: new Set() }
  return state
}

function change(next: Partial<UpdateCardsState>): void {
  state = { ...read(), ...next }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useUpdateCards(): UpdateCardsState {
  return useSyncExternalStore(subscribe, read)
}

export function openUpdateCard(key: string): void {
  change({ opened: new Set([...read().opened, key]) })
}

export function closeUpdateCard(key: string): void {
  change({ opened: new Set([...read().opened].filter((entry) => entry !== key)) })
}

function runView(run: UpdateNoticeRun): string {
  return `${run.runId}:${run.outcome}`
}

export function dismissUpdateCard(key: string, tool: UpdateNoticeTool): void {
  const cards = read()
  const dismissed = { ...cards.dismissed, [key]: tool.run?.version ?? tool.available }
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(dismissed))
  } catch {
    // Without storage the card comes back next launch.
  }
  change({
    dismissed,
    hiddenRuns: tool.run ? new Set([...cards.hiddenRuns, runView(tool.run)]) : cards.hiddenRuns
  })
  closeUpdateCard(key)
}

/** `autoOpen` is the main window's: another window shows only cards opened in it. */
export function updateCardShown(
  key: string,
  tool: UpdateNoticeTool,
  cards: UpdateCardsState,
  autoOpen: boolean
): boolean {
  if (cards.opened.has(key)) {
    return tool.updateAvailable || tool.run !== null
  }
  if (!autoOpen) {
    return false
  }
  if (tool.run) {
    return !cards.hiddenRuns.has(runView(tool.run))
  }
  return tool.updateAvailable && tool.important && cards.dismissed[key] !== tool.available
}
