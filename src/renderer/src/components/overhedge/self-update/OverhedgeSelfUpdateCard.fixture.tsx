// Overhedge: the fork update notice, the Settings rows and a server's row, in each state. Synthetic
// release data only.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OverhedgeSelfUpdateStatus } from '../../../../../shared/overhedge-self-update/self-update-contract'
import { forkReleaseNotesForNotice } from '../../../../../shared/overhedge-self-update/fork-release-selection'
import { OverhedgeSelfUpdateCard } from './OverhedgeSelfUpdateCard'
import { OverhedgeSelfUpdateSettingsView } from './OverhedgeSelfUpdateSettings'
import { OverhedgeServerSelfUpdateNoticeView } from './OverhedgeServerSelfUpdateNotice'

const NOTES = [
  'Orca **1.4.316** (upstream [v1.4.316](https://github.com/stablyai/orca/releases/tag/v1.4.316)) with the Overhedge patch, build 83, commit [`0123456789`](https://github.com/ferbiy/orca-overhedge/commit/0123456789).',
  '',
  '## Overhedge changes',
  '',
  '- **Account switching**: pin a chat to an account and move it at a usage limit.',
  '- **Decisions bar** collapses to one line while you type.',
  '- **Fix:** a pinned Claude terminal keeps its pin after an automatic switch restart.',
  '- Everything from build 82.'
].join('\n')

const BASE: OverhedgeSelfUpdateStatus = {
  version: 1,
  forkBuild: true,
  currentVersion: '1.4.316+overhedge.82.gbc40e1d75f',
  currentBuild: 82,
  checkEnabled: true,
  autoInstall: false,
  installKind: 'mac-app',
  noticeReason: null,
  lastCheckedAt: Date.UTC(2026, 11, 21, 12),
  checking: false,
  checkError: null,
  available: {
    tag: 'v1.4.316-overhedge.83',
    build: 83,
    base: '1.4.316',
    title: 'Orca 1.4.316 + Overhedge (build 83)',
    notes: forkReleaseNotesForNotice(NOTES),
    url: 'https://github.com/ferbiy/orca-overhedge/releases/tag/v1.4.316-overhedge.83',
    publishedAt: '2026-12-21T12:00:00Z',
    assetName: 'Orca-1.4.316_overhedge.83.g0123456789-mac-arm64.zip',
    assetSize: 286_000_000,
    releasesBehind: 1
  },
  install: { state: 'idle' }
}

const noop = (): void => {}

function card(status: OverhedgeSelfUpdateStatus, workingAgents: number | null = null) {
  return (
    <div className="p-4">
      <OverhedgeSelfUpdateCard
        status={status}
        workingAgents={workingAgents}
        onInstall={noop}
        onRestartAnyway={noop}
        onCancelRestart={noop}
        onDismiss={noop}
        onOpenRelease={noop}
      />
    </div>
  )
}

/** The markdown chunk loads lazily; until then the card shows the notes' source. */
function notesRendered(frame: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const check = (): void => {
      if (frame.querySelector('li')) {
        observer.disconnect()
        resolve()
      }
    }
    const observer = new MutationObserver(check)
    observer.observe(frame, { childList: true, subtree: true })
    check()
  })
}

const TAG = 'v1.4.316-overhedge.83'

export const available = defineFixture({
  width: 380,
  interact: notesRendered,
  render: () => card(BASE)
})
export const availableWide = defineFixture({
  width: 520,
  interact: notesRendered,
  render: () => card(BASE)
})
export const downloading = defineFixture({
  width: 380,
  interact: notesRendered,
  render: () => card({ ...BASE, install: { state: 'downloading', tag: TAG, percent: 42 } })
})
export const workingAgents = defineFixture({
  width: 380,
  interact: notesRendered,
  render: () => card(BASE, 3)
})
export const failed = defineFixture({
  width: 380,
  interact: notesRendered,
  render: () =>
    card({
      ...BASE,
      install: {
        state: 'error',
        tag: TAG,
        message: 'Orca-...-mac-arm64.zip: sha256 does not match SHA256SUMS'
      }
    })
})
export const debNoticeOnly = defineFixture({
  width: 380,
  interact: notesRendered,
  render: () =>
    card({
      ...BASE,
      installKind: 'notice-only',
      noticeReason: 'deb',
      available: BASE.available && { ...BASE.available, releasesBehind: 3 }
    })
})

function settings(status: OverhedgeSelfUpdateStatus) {
  return (
    <div className="px-4">
      <OverhedgeSelfUpdateSettingsView
        status={status}
        checkingNow={false}
        onCheckNow={noop}
        onChange={noop}
      />
    </div>
  )
}

export const settingsAvailable = defineFixture({ width: 640, render: () => settings(BASE) })
export const settingsUpToDateNarrow = defineFixture({
  width: 360,
  render: () => settings({ ...BASE, available: null })
})

function server(status: OverhedgeSelfUpdateStatus) {
  return (
    <div className="p-4 text-xs">
      <OverhedgeServerSelfUpdateNoticeView status={status} />
    </div>
  )
}

export const serverAvailable = defineFixture({
  width: 560,
  render: () => server({ ...BASE, installKind: 'notice-only', noticeReason: 'server' })
})
export const serverCurrentNarrow = defineFixture({
  width: 340,
  render: () =>
    server({ ...BASE, installKind: 'notice-only', noticeReason: 'server', available: null })
})
