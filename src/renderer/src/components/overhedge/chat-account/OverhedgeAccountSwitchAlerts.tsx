// Overhedge: one desktop notification per account switch (or refused switch) a host's account
// rules made. This Mac and each connected paired server are read every minute for events after the
// last one seen; the first read of a host only records where it stands. A host whose rule settings
// turn notifications off, or that predates account rules, brings none. Mounted in
// AppBackgroundServices. See OVERHEDGE.md, "Account rules".
import { useEffect } from 'react'
import { translate } from '@/i18n/i18n'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  localizeAccountRuleTimes,
  type AccountSwitchEvent
} from '../../../../../shared/claude-accounts/claude-account-rules'
import { readAccountRules } from './claude-account-rules-client'

const POLL_MS = 60_000
const SINCE_KEY = 'overhedge.accountSwitchAlerts.since.v1'

function readSince(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(SINCE_KEY) ?? '{}')
    const since: Record<string, number> = {}
    if (parsed && typeof parsed === 'object') {
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === 'number') {
          since[key] = value
        }
      }
    }
    return since
  } catch {
    return {}
  }
}

function writeSince(since: Record<string, number>): void {
  try {
    window.localStorage.setItem(SINCE_KEY, JSON.stringify(since))
  } catch {
    // Storage off: at worst a switch is announced again after a restart.
  }
}

function hosts(): { key: string; target: RuntimeClientTarget }[] {
  const list: { key: string; target: RuntimeClientTarget }[] = [
    { key: 'local', target: { kind: 'local' } }
  ]
  for (const [environmentId, entry] of readRuntimeStatuses()) {
    if (entry.status) {
      list.push({ key: environmentId, target: { kind: 'environment', environmentId } })
    }
  }
  return list
}

function announce(hostKey: string, event: AccountSwitchEvent): void {
  const chat = event.chatName ?? event.chatId
  const body = event.ok
    ? translate('overhedge.chatAccount.switchAlert', 'Moved to another account: {{reason}}', {
        reason: localizeAccountRuleTimes(event.reason)
      })
    : translate('overhedge.chatAccount.switchRefusedAlert', 'Not moved: {{reason}}', {
        reason: localizeAccountRuleTimes(event.refusal ?? event.reason)
      })
  void window.api.notifications
    .dispatch({
      source: 'agent-task-complete',
      notificationId: `overhedge-account-switch:${hostKey}:${event.id}`,
      mobileDeliveredByHost: true,
      terminalTitle: chat,
      agentState: 'waiting',
      agentLastAssistantMessage: body
    })
    .catch((error: unknown) => {
      console.warn('[overhedge-account-rules] notification failed', error)
    })
}

async function pollOnce(): Promise<void> {
  const since = readSince()
  for (const { key, target } of hosts()) {
    const known = since[key]
    const read = await readAccountRules(
      target,
      { eventsSince: known ?? 0 },
      { background: true }
    ).catch(() => null)
    if (!read || read.kind !== 'ready') {
      continue
    }
    const events = read.view.events
    const newest = events.reduce((max, event) => Math.max(max, event.at), known ?? 0)
    if (known !== undefined && read.view.settings.notify) {
      for (const event of events) {
        announce(key, event)
      }
    }
    since[key] = newest
  }
  writeSince(since)
}

export function OverhedgeAccountSwitchAlerts(): null {
  useEffect(() => {
    let running = false
    const run = (): void => {
      if (running) {
        return
      }
      running = true
      void pollOnce()
        .catch(() => undefined)
        .finally(() => {
          running = false
        })
    }
    const first = setTimeout(run, 15_000)
    const timer = setInterval(run, POLL_MS)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [])
  return null
}
