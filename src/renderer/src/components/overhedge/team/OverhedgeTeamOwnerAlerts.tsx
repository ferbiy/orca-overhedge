// Overhedge: the owner notification. While Orca runs, each team server this computer holds is read
// every minute; a teammate's new message to one of your own orchestrators brings one notification
// ("<person> via team access"). Announced ids are kept in localStorage, so a restart never repeats
// one; the very first read only records what is there. Mounted in AppBackgroundServices. See
// OVERHEDGE.md, "Team orchestrators".
import { useEffect } from 'react'
import { translate } from '@/i18n/i18n'
import type { TeamMessageForYou } from '../../../../../shared/overhedge-team/team-contract'
import { listTeamServers, readTeamStatus } from './team-client'
import { freshForYou } from './team-panel-model'

const POLL_MS = 60_000
const SEEN_KEY = 'overhedge.teamAlerts.seen.v1'
const SEEN_MAX = 500

function readSeen(): { ids: Set<string>; first: boolean } {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY)
    if (raw === null) {
      return { ids: new Set(), first: true }
    }
    const parsed: unknown = JSON.parse(raw)
    return {
      ids: new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []),
      first: false
    }
  } catch {
    return { ids: new Set(), first: true }
  }
}

function writeSeen(ids: Set<string>): void {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...ids].slice(-SEEN_MAX)))
  } catch {
    // Storage full or off: at worst a message is announced again after a restart.
  }
}

function announce(item: TeamMessageForYou): void {
  void window.api.notifications
    .dispatch({
      source: 'agent-task-complete',
      notificationId: `overhedge-team:${item.id}`,
      mobileDeliveredByHost: true,
      terminalTitle: item.chat,
      agentState: 'waiting',
      agentLastAssistantMessage: translate(
        'overhedge.team.alertBody',
        '{{person}} via team access: {{text}}',
        { person: item.from, text: item.preview }
      )
    })
    .catch((error: unknown) => {
      console.warn('[overhedge-team] notification failed', error)
    })
}

async function pollOnce(): Promise<void> {
  const servers = await listTeamServers()
  if (servers.length === 0) {
    return
  }
  const seen = readSeen()
  for (const server of servers) {
    const answer = await readTeamStatus(server.id)
    if (!answer.ok) {
      continue
    }
    for (const item of freshForYou(answer.result.forYou, seen.ids)) {
      seen.ids.add(item.id)
      if (!seen.first) {
        announce(item)
      }
    }
  }
  writeSeen(seen.ids)
}

export function OverhedgeTeamOwnerAlerts(): null {
  useEffect(() => {
    let stopped = false
    const run = (): void => {
      void pollOnce().catch(() => undefined)
    }
    const first = setTimeout(run, 10_000)
    const timer = setInterval(() => {
      if (!stopped) {
        run()
      }
    }, POLL_MS)
    return () => {
      stopped = true
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [])
  return null
}
