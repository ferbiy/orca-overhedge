// Overhedge: one read for a Claude Code panel (`agentSession.claudeStatus`, `.claudeMemory`, ...) on
// the chat's own host. A host whose Orca answers `method_not_found` is remembered per method, so
// the composer sends that command to the host as text instead of opening a panel that can't load.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { isMethodNotFound } from '../remote-control/remote-control-view-model'
import { remoteControlHostKey } from '../remote-control/remote-control-client'
import { errorMessage } from '../../../../../shared/errors/error-message'
import type { RpcMethodName } from '../../../../../shared/rpc-contract/rpc-params-catalog.generated'

const PANEL_READ_TIMEOUT_MS = 15_000

export type ClaudePanelRead<T> =
  | { kind: 'loading' }
  | { kind: 'answer'; value: T }
  | { kind: 'unsupported' }
  | { kind: 'unreachable'; error: string }

const unsupported = new Set<string>()

function key(method: string, target: RuntimeClientTarget): string {
  return `${method}\u0000${remoteControlHostKey(target)}`
}

/** False once the chat's host answered `method_not_found` for this method. */
export function claudePanelReadSupported(method: string, target: RuntimeClientTarget): boolean {
  return !unsupported.has(key(method, target))
}

export function resetClaudePanelReadsForTests(): void {
  unsupported.clear()
}

/** One read; never throws. */
export function readClaudePanel<T>(
  method: RpcMethodName,
  target: RuntimeClientTarget,
  sessionId: string
): Promise<ClaudePanelRead<T>> {
  return callClaudePanel<T>(method, target, { sessionId })
}

/** One call with the panel's own params (e.g. `/add-dir`'s add); never throws. */
export async function callClaudePanel<T>(
  method: RpcMethodName,
  target: RuntimeClientTarget,
  params: { sessionId: string } & Record<string, unknown>
): Promise<ClaudePanelRead<T>> {
  try {
    const value = await callRuntimeRpc<T>(target, method, params, {
      timeoutMs: PANEL_READ_TIMEOUT_MS
    })
    return { kind: 'answer', value }
  } catch (error) {
    if (isMethodNotFound(error)) {
      unsupported.add(key(method, target))
      return { kind: 'unsupported' }
    }
    return { kind: 'unreachable', error: errorMessage(error) }
  }
}
