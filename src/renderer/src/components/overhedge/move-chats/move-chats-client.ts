// Overhedge: the Move dialog's one RPC, `accounts.migrateClaudeChats`, on the host a workspace
// lives on. A host that predates the method (or its `plan`) reads as unsupported, and the dialog
// and its entry points hide.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { hasRuntimeRpcErrorCode } from '../../../../../shared/remote-runtime/rpc/runtime-rpc-error-code'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  MIGRATE_CLAUDE_CHATS_METHOD,
  type MigrateClaudeChatsParams,
  type MigrateClaudeChatsResult
} from '../../../../../shared/claude-accounts/claude-chat-migration-plan'
import { errorMessage } from '../../../../../shared/errors/error-message'

export type MoveChatsCallResult =
  | {
      kind: 'ok'
      result: MigrateClaudeChatsResult & { plan: NonNullable<MigrateClaudeChatsResult['plan']> }
    }
  /** The host has no such method, or answers without `plan`: hide the feature there. */
  | { kind: 'unsupported' }
  /** The host refused (no managed accounts, bad target): `lines` says why. */
  | { kind: 'refused'; lines: string[] }
  | { kind: 'error'; message: string }

/** Idle wait for terminal restarts, shared by all panes of one move. */
export const MOVE_TERMINAL_IDLE_WAIT_SECONDS = 120

const unsupportedTargets = new Set<string>()

function targetKey(target: RuntimeClientTarget): string {
  return target.kind === 'local' ? 'local' : `env:${target.environmentId}`
}

/** False once a host answered `method_not_found` (this app session). */
export function isMoveChatsKnownUnsupported(target: RuntimeClientTarget): boolean {
  return unsupportedTargets.has(targetKey(target))
}

export async function callMigrateClaudeChats(
  target: RuntimeClientTarget,
  params: MigrateClaudeChatsParams
): Promise<MoveChatsCallResult> {
  try {
    const result = await callRuntimeRpc<MigrateClaudeChatsResult>(
      target,
      MIGRATE_CLAUDE_CHATS_METHOD,
      params,
      // A real move may wait for terminal panes to go idle before restarting them.
      { timeoutMs: params.dryRun ? 30_000 : (MOVE_TERMINAL_IDLE_WAIT_SECONDS + 60) * 1000 }
    )
    // A move whose terminal restarts partly failed is not ok but still has rows to show.
    if (
      !result.ok &&
      !result.plan?.some((row) => row.status === 'moved' || row.status === 'failed')
    ) {
      return { kind: 'refused', lines: result.lines }
    }
    if (!result.plan) {
      unsupportedTargets.add(targetKey(target))
      return { kind: 'unsupported' }
    }
    return { kind: 'ok', result: { ...result, plan: result.plan } }
  } catch (error) {
    if (hasRuntimeRpcErrorCode(error, 'method_not_found')) {
      unsupportedTargets.add(targetKey(target))
      return { kind: 'unsupported' }
    }
    return { kind: 'error', message: errorMessage(error) }
  }
}
