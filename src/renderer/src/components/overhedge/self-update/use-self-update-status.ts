// Overhedge: one host's fork update status. Reads with `if-due` (the host asks GitHub at most every
// few hours), re-reads every half hour, and every second while a download or restart runs.
import { useCallback, useEffect, useState } from 'react'
import type { OverhedgeSelfUpdateStatus } from '../../../../../shared/overhedge-self-update/self-update-contract'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { readSelfUpdateStatus } from './self-update-client'

const IDLE_POLL_MS = 30 * 60_000
const BUSY_POLL_MS = 1_000

export function selfUpdateBusy(status: OverhedgeSelfUpdateStatus | null): boolean {
  const state = status?.install.state
  return state === 'downloading' || state === 'verifying' || state === 'restarting'
}

export function useSelfUpdateStatus(
  target: RuntimeClientTarget,
  targetKey: string
): {
  status: OverhedgeSelfUpdateStatus | null
  setStatus: (status: OverhedgeSelfUpdateStatus | null) => void
  checkNow: () => Promise<void>
  checkingNow: boolean
} {
  const [status, setStatus] = useState<OverhedgeSelfUpdateStatus | null>(null)
  const [checkingNow, setCheckingNow] = useState(false)
  const [tick, setTick] = useState(0)
  const busy = selfUpdateBusy(status)

  useEffect(() => {
    let current = true
    readSelfUpdateStatus(target, busy ? undefined : 'if-due')
      .then((next) => {
        if (current) {
          setStatus(next)
        }
      })
      .catch(() => {})
    const timer = setTimeout(
      () => setTick((value) => value + 1),
      busy ? BUSY_POLL_MS : IDLE_POLL_MS
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- targetKey stands for target; tick re-reads.
  }, [targetKey, tick, busy])

  const checkNow = useCallback(async () => {
    setCheckingNow(true)
    try {
      setStatus(await readSelfUpdateStatus(target, 'now'))
    } finally {
      setCheckingNow(false)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- targetKey stands for target.
  }, [targetKey])

  return { status, setStatus, checkNow, checkingNow }
}
