// Overhedge: the chat header's Remote Control state. Read on mount, when the popover opens, and
// whenever the chat's transcript gets or revises a Remote Control row (`/rc`, the button and a
// restarted Claude all write one), so no subscription of its own. See OVERHEDGE.md,
// "Remote Control button".
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  callRemoteControl,
  publishRemoteControlRowKey,
  useRemoteControlRowKey
} from './remote-control-client'
import { latestRemoteControlRowKey, type RemoteControlView } from './remote-control-view-model'

export type RemoteControlHandle = {
  view: RemoteControlView
  /** A toggle sent from this button and not yet answered. */
  busy: boolean
  refresh: () => void
  turn: (on: boolean, name: string) => void
}

export function useRemoteControl(
  target: RuntimeClientTarget,
  sessionId: string,
  open: boolean
): RemoteControlHandle {
  const [view, setView] = useState<RemoteControlView>({ kind: 'loading' })
  const [busy, setBusy] = useState(false)
  const rowKey = useRemoteControlRowKey(sessionId)
  // Only the newest call's answer is shown; an older one landing late is dropped.
  const latest = useRef(0)
  const read = useCallback(() => {
    const call = ++latest.current
    void callRemoteControl(target, { sessionId, action: 'status' }).then((next) => {
      if (call === latest.current) {
        setView(next)
      }
    })
  }, [target, sessionId])
  useEffect(() => {
    read()
  }, [read, rowKey])
  useEffect(() => {
    if (open) {
      read()
    }
  }, [open, read])
  const turn = useCallback(
    (on: boolean, name: string) => {
      const call = ++latest.current
      setBusy(true)
      void callRemoteControl(
        target,
        on ? { sessionId, action: 'enable', name } : { sessionId, action: 'disable' }
      ).then((next) => {
        if (call === latest.current) {
          setView(next)
        }
        setBusy(false)
      })
    },
    [target, sessionId]
  )
  return { view, busy, refresh: read, turn }
}

/** Called once by the chat's structured view: publishes the newest Remote Control row it shows. */
export function useOverhedgeRemoteControlRowWatch(
  sessionId: string,
  journalItems: readonly AgentJournalRenderItem[] | undefined
): void {
  const key = useMemo(() => latestRemoteControlRowKey(journalItems ?? []), [journalItems])
  useEffect(() => {
    publishRemoteControlRowKey(sessionId, key)
  }, [sessionId, key])
}
