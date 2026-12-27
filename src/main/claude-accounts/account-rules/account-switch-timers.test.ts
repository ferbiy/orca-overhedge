// Overhedge: which session timers a Claude transcript shows as still live, so an account switch
// can ask the chat to make them again (Claude Code keeps them only in the running process).
import { expect, it } from 'vitest'
import { liveSessionTimers, timerReplayInstruction } from './account-switch-timers'

const T0 = Date.parse('2026-12-21T10:00:00Z')
const iso = (ms: number) => new Date(ms).toISOString()

function use(at: number, id: string, name: string, input: Record<string, unknown>): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp: iso(at),
    message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] }
  })
}

function result(at: number, id: string, text: string, isError = false): string {
  return JSON.stringify({
    type: 'user',
    timestamp: iso(at),
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: id,
          content: text,
          ...(isError ? { is_error: true } : {})
        }
      ]
    }
  })
}

/** A one-shot cron for this wall-clock moment, in the clock the schedule is read in. */
function at(ms: number): string {
  const d = new Date(ms)
  return `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *`
}

it('keeps live crons and the newest wakeup, drops deleted, fired, failed and older ones', () => {
  const minute = 60_000
  const transcript = [
    // Before the last restart: already gone.
    use(T0 - 10 * minute, 't0', 'CronCreate', {
      cron: '*/5 * * * *',
      prompt: 'old',
      recurring: true
    }),
    result(T0 - 10 * minute, 't0', 'Scheduled job aaaa1111'),
    use(T0 + minute, 't1', 'CronCreate', {
      cron: '*/30 * * * *',
      prompt: 'checkpoint',
      recurring: true
    }),
    result(T0 + minute, 't1', 'Scheduled recurring job bbbb2222 (*/30 * * * *)'),
    use(T0 + 2 * minute, 't2', 'CronCreate', {
      cron: '0 * * * *',
      prompt: 'deleted',
      recurring: true
    }),
    result(T0 + 2 * minute, 't2', 'Scheduled recurring job cccc3333'),
    use(T0 + 3 * minute, 't3', 'CronDelete', { id: 'cccc3333' }),
    result(T0 + 3 * minute, 't3', 'Cancelled job cccc3333'),
    // A one-shot due five minutes on has fired two hours later; one due in six hours has not.
    use(T0 + 3 * minute, 't4', 'CronCreate', {
      cron: at(T0 + 5 * minute),
      prompt: 'fired',
      recurring: false
    }),
    result(T0 + 3 * minute, 't4', 'Scheduled one-shot job dddd4444'),
    use(T0 + 4 * minute, 't5', 'CronCreate', {
      cron: at(T0 + 360 * minute),
      prompt: 'tonight',
      recurring: false
    }),
    result(T0 + 4 * minute, 't5', 'Scheduled one-shot job eeee5555'),
    use(T0 + 5 * minute, 't6', 'CronCreate', { cron: 'bad', prompt: 'failed', recurring: true }),
    result(T0 + 5 * minute, 't6', 'Invalid cron', true),
    use(T0 + 100 * minute, 't7', 'ScheduleWakeup', { delaySeconds: 1800, prompt: 'loop pass 1' }),
    result(T0 + 100 * minute, 't7', 'ok'),
    use(T0 + 110 * minute, 't8', 'ScheduleWakeup', { delaySeconds: 1800, prompt: 'loop pass 2' }),
    result(T0 + 110 * minute, 't8', 'ok'),
    'not json',
    ''
  ].join('\n')

  const timers = liveSessionTimers(transcript, T0, T0 + 120 * minute)

  expect(timers.map((timer) => timer.prompt)).toEqual(['checkpoint', 'tonight', 'loop pass 2'])
  expect(timers[2]).toMatchObject({ kind: 'wakeup', dueAt: T0 + 110 * minute + 1_800_000 })
  // A week later the recurring cron has expired by itself.
  expect(liveSessionTimers(transcript, T0, T0 + 8 * 24 * 60 * minute)).toEqual([])
})

it('replays each prompt complete: newlines, quotes and length kept', () => {
  const prompt = `Checkpoint:\n  run \`git status\` && say "done"\n${'x'.repeat(900)}\nlast line`
  const text = timerReplayInstruction(
    [{ kind: 'cron', cron: '*/30 * * * *', prompt, recurring: true, createdAt: T0 }],
    T0
  )
  const quoted = /prompt ("(?:[^"\\]|\\.)*")$/m.exec(text)?.[1]
  expect(quoted && JSON.parse(quoted)).toBe(prompt)
})
