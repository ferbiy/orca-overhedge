// Overhedge: asks hosts for `overhedge.usage.range`, in parallel, each with a timeout, and turns
// every outcome into a UsageRangeHostAnswer. A host without the method is "too old", never zeros.
import * as z from 'zod'
import {
  OVERHEDGE_USAGE_RANGE_METHOD,
  type OverhedgeUsageRangeParams,
  type OverhedgeUsageRangeResult
} from '../../../../../shared/overhedge-usage/usage-range-contract'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { UsageRangeHostAnswer } from './usage-range-model'
import { errorMessage } from '../../../../../shared/errors/error-message'
import type { RpcMethodName } from '../../../../../shared/rpc-contract/rpc-params-catalog.generated'

export const USAGE_RANGE_TIMEOUT_MS = 20_000

export type UsageRangeHost = { key: string; name: string; target: RuntimeClientTarget }

export type UsageRangeCaller = (
  target: RuntimeClientTarget,
  method: RpcMethodName,
  params: unknown,
  options: { timeoutMs: number; background: boolean }
) => Promise<unknown>

const TOO_OLD_CODES = new Set(['method_not_found', 'incompatible_runtime'])

const ErrorWithCode = z.looseObject({ code: z.string() })
// Loose: only what the overview needs to tell an answer from something else.
const RangeResultShape = z.looseObject({ hostId: z.string(), providers: z.array(z.unknown()) })

function errorCode(error: unknown): string | null {
  const parsed = ErrorWithCode.safeParse(error)
  return parsed.success ? parsed.data.code : null
}

function isRangeResult(value: unknown): value is OverhedgeUsageRangeResult {
  return RangeResultShape.safeParse(value).success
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
      return { key: host.key, name: host.name, state: 'error' }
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
        message: errorMessage(error)
      }
    }
    return {
      key: host.key,
      name: host.name,
      state: 'error',
      message: errorMessage(error)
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
