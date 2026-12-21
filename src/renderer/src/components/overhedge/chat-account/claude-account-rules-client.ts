// Overhedge: the account rules' calls to a chat's own host (the pill's Rules section and the switch
// notifications). A host without the methods answers method_not_found and is not asked again.
// See OVERHEDGE.md, "Account rules".
import { callRuntimeRpc } from '../../../runtime/rpc/calls/runtime-rpc-call'
import { executionHostIdForStructuredTarget } from '../../../runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  AccountRuleSettings,
  AccountRulesView
} from '../../../../../shared/claude-accounts/claude-account-rules'
import { isMethodNotFound } from './claude-chat-account-client'

const READ_TIMEOUT_MS = 15_000
const WRITE_TIMEOUT_MS = 30_000

const unsupportedHosts = new Set<string>()

export type AccountRulesRead = { kind: 'unsupported' } | { kind: 'ready'; view: AccountRulesView }

export type AccountRulesWrite = { ok: boolean; lines: string[] }

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function isView(value: unknown): value is AccountRulesView {
  return (
    isObject(value) &&
    Array.isArray(value.rules) &&
    Array.isArray(value.events) &&
    Array.isArray(value.accounts) &&
    isObject(value.settings)
  )
}

function readView(value: unknown): AccountRulesView | null {
  return isView(value) ? value : null
}

async function guarded<T>(
  target: RuntimeClientTarget,
  call: () => Promise<T>
): Promise<T | { kind: 'unsupported' }> {
  const key = executionHostIdForStructuredTarget(target)
  if (unsupportedHosts.has(key)) {
    return { kind: 'unsupported' }
  }
  try {
    return await call()
  } catch (error) {
    if (isMethodNotFound(error)) {
      unsupportedHosts.add(key)
      return { kind: 'unsupported' }
    }
    throw error
  }
}

export async function readAccountRules(
  target: RuntimeClientTarget,
  params: { chatId?: string; eventsSince?: number },
  options: { background?: boolean } = {}
): Promise<AccountRulesRead> {
  return guarded(target, async () => {
    const result = await callRuntimeRpc<unknown>(target, 'accounts.claudeAccountRules', params, {
      timeoutMs: READ_TIMEOUT_MS,
      background: options.background
    })
    const view = readView(result)
    return view ? { kind: 'ready' as const, view } : { kind: 'unsupported' as const }
  })
}

function writeResult(value: unknown): AccountRulesWrite {
  if (!isObject(value)) {
    return { ok: false, lines: [] }
  }
  const lines = Array.isArray(value.lines)
    ? value.lines.filter((line): line is string => typeof line === 'string')
    : []
  return { ok: value.ok === true, lines }
}

export async function removeAccountRules(
  target: RuntimeClientTarget,
  ids: readonly string[]
): Promise<AccountRulesWrite> {
  const result = await callRuntimeRpc<unknown>(
    target,
    'accounts.claudeAccountRuleRemove',
    { ids: [...ids] },
    { timeoutMs: WRITE_TIMEOUT_MS }
  )
  return writeResult(result)
}

export async function saveAccountRuleSettings(
  target: RuntimeClientTarget,
  patch: Partial<Pick<AccountRuleSettings, 'mail' | 'followLimits' | 'notify'>>
): Promise<AccountRulesWrite> {
  const result = await callRuntimeRpc<unknown>(
    target,
    'accounts.claudeAccountRuleSettings',
    patch,
    { timeoutMs: WRITE_TIMEOUT_MS }
  )
  return writeResult(result)
}

/** Test seam. */
export function resetAccountRulesClientForTests(): void {
  unsupportedHosts.clear()
}
