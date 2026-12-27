// Overhedge: asks a host (this app, or a paired server) for `overhedge.selfUpdate.*`. A host
// without the methods (official Orca, older fork builds) answers null and every control hides.
import * as z from 'zod'
import {
  OVERHEDGE_SELF_UPDATE_INSTALL_METHOD,
  OVERHEDGE_SELF_UPDATE_PREFS_METHOD,
  OVERHEDGE_SELF_UPDATE_STATUS_METHOD,
  type OverhedgeSelfUpdateInstallResult,
  type OverhedgeSelfUpdateStatus
} from '../../../../../shared/overhedge-self-update/self-update-contract'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callRuntimeRpc } from '../../../runtime/rpc/calls/runtime-rpc-call'

const TOO_OLD_CODES = new Set(['method_not_found', 'incompatible_runtime'])
const ErrorWithCode = z.looseObject({ code: z.string() })
const StatusShape = z.looseObject({ version: z.literal(1), forkBuild: z.boolean() })

export const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

export function isTooOldHostError(error: unknown): boolean {
  const parsed = ErrorWithCode.safeParse(error)
  return parsed.success && TOO_OLD_CODES.has(parsed.data.code)
}

function asStatus(value: unknown): OverhedgeSelfUpdateStatus | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: shape-checked; the host built it from the shared contract.
  return StatusShape.safeParse(value).success ? (value as OverhedgeSelfUpdateStatus) : null
}

/** Null when the host has no fork self-update; throws other errors (offline, timeout). */
export async function readSelfUpdateStatus(
  target: RuntimeClientTarget,
  check?: 'if-due' | 'now'
): Promise<OverhedgeSelfUpdateStatus | null> {
  try {
    const result = await callRuntimeRpc<unknown>(
      target,
      OVERHEDGE_SELF_UPDATE_STATUS_METHOD,
      check ? { check } : {},
      // Background: a status read must never wake a host Orca stopped while idle.
      { timeoutMs: 30_000, background: target.kind === 'environment' }
    )
    return asStatus(result)
  } catch (error) {
    if (isTooOldHostError(error)) {
      return null
    }
    throw error
  }
}

export async function writeSelfUpdatePrefs(
  patch: { checkEnabled?: boolean; autoInstall?: boolean },
  target: RuntimeClientTarget = LOCAL_TARGET
): Promise<OverhedgeSelfUpdateStatus | null> {
  return asStatus(await callRuntimeRpc<unknown>(target, OVERHEDGE_SELF_UPDATE_PREFS_METHOD, patch))
}

/** Only ever this computer: a paired server is never updated from a client. */
export async function installSelfUpdate(
  tag: string,
  restartWithWorkingAgents: boolean
): Promise<OverhedgeSelfUpdateInstallResult> {
  return await callRuntimeRpc<OverhedgeSelfUpdateInstallResult>(
    LOCAL_TARGET,
    OVERHEDGE_SELF_UPDATE_INSTALL_METHOD,
    { tag, restartWithWorkingAgents }
  )
}
