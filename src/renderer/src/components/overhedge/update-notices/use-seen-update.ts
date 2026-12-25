import { useEffect, useState } from 'react'
import type { UpdateNoticeTool } from '../../../../../shared/update-notices/update-notice-contract'

/** Long enough that a click already on its way lands on nothing. */
const LOOK_AGAIN_MS = 2_000

export type SeenUpdate = Pick<UpdateNoticeTool, 'id' | 'available' | 'command'>

function signature({ available, command }: SeenUpdate): string {
  return JSON.stringify([available, command])
}

/**
 * What Update may start: the version and command this card has shown for a while. When the tool
 * replaces them under an open card, `ready` is false for a moment and `changed` stays true.
 */
export function useSeenUpdate(tool: SeenUpdate): {
  seen: SeenUpdate
  ready: boolean
  changed: boolean
} {
  const [seen, setSeen] = useState(tool)
  const [changed, setChanged] = useState(false)
  const ready = signature(seen) === signature(tool)
  if (!ready && !changed) {
    setChanged(true)
  }
  useEffect(() => {
    if (ready) {
      return
    }
    const timer = setTimeout(() => setSeen(tool), LOOK_AGAIN_MS)
    return () => clearTimeout(timer)
  }, [ready, tool])
  return { seen, ready, changed }
}
