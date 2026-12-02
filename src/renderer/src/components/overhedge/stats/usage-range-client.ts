// Overhedge: asks hosts for `overhedge.usage.range`, in parallel, each with a timeout, and turns
// every outcome into a UsageRangeHostAnswer. A host without the method is "too old", never zeros.
import {
  OVERHEDGE_USAGE_RANGE_METHOD,
  type OverhedgeUsageRangeParams,
  type OverhedgeUsageRangeResult
} from '../../../../../shared/overhedge-usage/usage-range-contract'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { UsageRangeHostAnswer } from './usage-range-model'

export const USAGE_RANGE_TIMEOUT_MS = 20_000

export type UsageRangeHost = { key: string; name: string; target: RuntimeClientTarget }

export type UsageRangeCaller = (
  target: RuntimeClientTarget,
  method: string,
  params: unknown,
  options: { timeoutMs: number; background: boolean }
) => Promise<unknown>

const TOO_OLD_CODES = new Set(['method_not_found', 'incompatible_runtime'])

function errorCode(error: unknown): string | null {
  const code = error && typeof error === 'object' ? Reflect.get(error, 'code') : null
  return typeof code === 'string' ? code : null
}

function isRangeResult(value: unknown): value is OverhedgeUsageRangeResult {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof Reflect.get(value, 'hostId') === 'string' &&
    Array.isArray(Reflect.get(value, 'providers'))
  )
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Object.assign(new Error('timeout'), { code: 'timeout' })),
      ms
    )
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}

export async function fetchUsageRangeAnswer(
  host: UsageRangeHost,
  params: OverhedgeUsageRangeParams,
  call: UsageRangeCaller,
  timeoutMs = USAGE_RANGE_TIMEOUT_MS
): Promise<UsageRangeHostAnswer> {
  try {
    const result = await withTimeout(
      // Background: showing totals must never wake a host Orca stopped while idle.
      call(host.target, OVERHEDGE_USAGE_RANGE_METHOD, params, { timeoutMs, background: true }),
      timeoutMs + 1_000
    )
    if (!isRangeResult(result)) {
      return { key: host.key, name: host.name, state: 'error', message: 'Unexpected answer' }
    }
    return { key: host.key, name: host.name, state: 'ok', result }
  } catch (error) {
    const code = errorCode(error)
    if (code && TOO_OLD_CODES.has(code)) {
      return { key: host.key, name: host.name, state: 'too-old' }
    }
    if (host.target.kind === 'environment') {
      return {
        key: host.key,
        name: host.name,
        state: 'offline',
        message: error instanceof Error ? error.message : String(error)
      }
    }
    return {
      key: host.key,
      name: host.name,
      state: 'error',
      message: error instanceof Error ? error.message : String(error)
    }
  }
}

/** Every host at once; answers keep the hosts' order so the first host of a runtime counts. */
export function fetchUsageRangeAnswers(
  hosts: readonly UsageRangeHost[],
  params: OverhedgeUsageRangeParams,
  call: UsageRangeCaller,
  timeoutMs = USAGE_RANGE_TIMEOUT_MS
): Promise<UsageRangeHostAnswer[]> {
  return Promise.all(hosts.map((host) => fetchUsageRangeAnswer(host, params, call, timeoutMs)))
}
