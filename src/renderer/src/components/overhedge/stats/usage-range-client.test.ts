import { describe, expect, it, vi } from 'vitest'
import { fetchUsageRangeAnswers, type UsageRangeHost } from './usage-range-client'
import { sampleRangeResult } from './usage-range-sample.test-fixture'

const params = { from: '2026-11-03', to: '2026-12-02', scope: 'orca' as const }
const local: UsageRangeHost = { key: 'local', name: 'This computer', target: { kind: 'local' } }
const server = (id: string): UsageRangeHost => ({
  key: `environment:${id}`,
  name: id,
  target: { kind: 'environment', environmentId: id }
})
const failure = (code: string) => Object.assign(new Error(code), { code })

describe('fetchUsageRangeAnswers', () => {
  it('asks every host in the background and keeps their order', async () => {
    const call = vi.fn(async (target: UsageRangeHost['target']) =>
      sampleRangeResult({ hostId: target.kind === 'local' ? 'mac' : 'srv' })
    )
    const answers = await fetchUsageRangeAnswers([local, server('srv')], params, call)
    expect(answers.map((answer) => [answer.key, answer.state])).toEqual([
      ['local', 'ok'],
      ['environment:srv', 'ok']
    ])
    expect(call).toHaveBeenCalledWith(local.target, 'overhedge.usage.range', params, {
      timeoutMs: 20_000,
      background: true
    })
  })

  it('calls an older Orca too old, an unreachable server offline, and a hung one offline', async () => {
    vi.useFakeTimers()
    try {
      const call = vi.fn(async (target: UsageRangeHost['target']) => {
        const id = target.kind === 'environment' ? target.environmentId : 'local'
        if (id === 'old') {
          throw failure('method_not_found')
        }
        if (id === 'down') {
          throw failure('runtime_unavailable')
        }
        if (id === 'hung') {
          return new Promise(() => {})
        }
        return { nonsense: true }
      })
      const pending = fetchUsageRangeAnswers(
        [local, server('old'), server('down'), server('hung')],
        params,
        call,
        1_000
      )
      await vi.advanceTimersByTimeAsync(2_500)
      const answers = await pending
      expect(answers.map((answer) => answer.state)).toEqual([
        'error',
        'too-old',
        'offline',
        'offline'
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})
