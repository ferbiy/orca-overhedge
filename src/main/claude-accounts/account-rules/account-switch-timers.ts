// Overhedge: Claude Code keeps a session's timers (CronCreate jobs, ScheduleWakeup) only in the
// running process, so every account switch (a restart with --resume) drops them. Before a switch
// Orca reads the chat's transcript for the timers still live, so the chat can be asked to make
// them again after the resume, or at least told how many were lost. See OVERHEDGE.md,
// "Account rules".
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isRunnableAutomationCronSchedule } from '../../../shared/automations/scheduling/automation-schedule-parsing'
import { nextAutomationOccurrenceAfter } from '../../../shared/automations/scheduling/automation-schedule-occurrences'

/** Recurring session crons expire by themselves after this long (Claude Code's limit). */
const RECURRING_CRON_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000
/** A transcript bigger than this is read from its end only. */
const MAX_TRANSCRIPT_BYTES = 32 * 1024 * 1024

export type SessionTimer =
  | { kind: 'cron'; cron: string; prompt: string; recurring: boolean; createdAt: number }
  | { kind: 'wakeup'; dueAt: number; prompt: string; createdAt: number }

type ToolUse = { id: string; name: string; input: Record<string, unknown>; at: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function resultText(content: unknown): string {
  if (typeof content === 'string') {
    return content
  }
  return Array.isArray(content)
    ? content
        .map((part) => (isRecord(part) && typeof part.text === 'string' ? part.text : ''))
        .join('\n')
    : ''
}

/** The job id CronCreate reported (`Scheduled job 3f2a...`), when its text names one. */
function jobIdOf(text: string): string | null {
  return /\b(?:job|id)\b[\s:#"'=]*([A-Za-z0-9][\w-]{3,})/i.exec(text)?.[1] ?? null
}

/**
 * The timers a transcript shows as still live at `now`: created after `since` and not deleted,
 * a one-shot cron not yet due, a recurring cron younger than its lifetime, a wakeup not yet due.
 */
export function liveSessionTimers(transcript: string, since: number, now: number): SessionTimer[] {
  const uses = new Map<string, ToolUse>()
  const results = new Map<string, { text: string; error: boolean }>()
  for (const line of transcript.split('\n')) {
    if (
      !line.includes('Cron') &&
      !line.includes('ScheduleWakeup') &&
      !line.includes('tool_result')
    ) {
      continue
    }
    let entry: unknown
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    if (!isRecord(entry) || !isRecord(entry.message) || !Array.isArray(entry.message.content)) {
      continue
    }
    const at = typeof entry.timestamp === 'string' ? Date.parse(entry.timestamp) : Number.NaN
    for (const part of entry.message.content) {
      if (!isRecord(part)) {
        continue
      }
      if (
        part.type === 'tool_use' &&
        typeof part.id === 'string' &&
        typeof part.name === 'string' &&
        isRecord(part.input) &&
        Number.isFinite(at)
      ) {
        uses.set(part.id, { id: part.id, name: part.name, input: part.input, at })
      } else if (part.type === 'tool_result' && typeof part.tool_use_id === 'string') {
        results.set(part.tool_use_id, {
          text: resultText(part.content),
          error: part.is_error === true
        })
      }
    }
  }
  const deleted = new Set<string>()
  for (const use of uses.values()) {
    if (use.name === 'CronDelete' && typeof use.input.id === 'string' && use.at > since) {
      deleted.add(use.input.id)
    }
  }
  const timers: SessionTimer[] = []
  for (const use of uses.values()) {
    const result = results.get(use.id)
    if (use.at <= since || !result || result.error) {
      continue
    }
    const prompt = typeof use.input.prompt === 'string' ? use.input.prompt : ''
    if (use.name === 'CronCreate' && typeof use.input.cron === 'string') {
      const jobId = jobIdOf(result.text)
      if (jobId && deleted.has(jobId)) {
        continue
      }
      const recurring = use.input.recurring !== false
      if (
        recurring
          ? now - use.at > RECURRING_CRON_LIFETIME_MS
          : !oneShotPending(use.input.cron, use.at, now)
      ) {
        continue
      }
      timers.push({ kind: 'cron', cron: use.input.cron, prompt, recurring, createdAt: use.at })
    } else if (use.name === 'ScheduleWakeup' && typeof use.input.delaySeconds === 'number') {
      const dueAt = use.at + use.input.delaySeconds * 1000
      if (dueAt > now) {
        timers.push({ kind: 'wakeup', dueAt, prompt, createdAt: use.at })
      }
    }
  }
  // A /loop re-arms its wakeup every pass: only its newest one is live.
  const newestWakeup = timers
    .filter((timer) => timer.kind === 'wakeup')
    .reduce<SessionTimer | null>((a, b) => (a && a.createdAt > b.createdAt ? a : b), null)
  return timers.filter((timer) => timer.kind === 'cron' || timer === newestWakeup)
}

function oneShotPending(cron: string, createdAt: number, now: number): boolean {
  if (!isRunnableAutomationCronSchedule(cron)) {
    return false
  }
  try {
    return nextAutomationOccurrenceAfter(cron, createdAt, createdAt) > now
  } catch {
    return false
  }
}

/** `<home>/projects/<cwd>/<session>.jsonl` under the first home that has it. */
export async function findClaudeTranscript(
  homes: readonly string[],
  claudeSessionId: string
): Promise<string | null> {
  if (!/^[\w-]+$/.test(claudeSessionId)) {
    return null
  }
  for (const home of homes) {
    const projects = join(home, 'projects')
    const folders = await readdir(projects).catch(() => [] as string[])
    for (const folder of folders) {
      const path = join(projects, folder, `${claudeSessionId}.jsonl`)
      const text = await readFile(path, 'utf8').catch(() => null)
      if (text !== null) {
        return text.length > MAX_TRANSCRIPT_BYTES ? text.slice(-MAX_TRANSCRIPT_BYTES) : text
      }
    }
  }
  return null
}

function oneLine(text: string, max = 600): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 3)}...` : flat
}

/** What the switched chat is asked to do so its timers run again under the new account. */
export function timerReplayInstruction(timers: readonly SessionTimer[], now: number): string {
  const lines = timers.map((timer, index) =>
    timer.kind === 'cron'
      ? `${index + 1}. CronCreate with cron ${JSON.stringify(timer.cron)}, recurring ${timer.recurring}, prompt ${JSON.stringify(oneLine(timer.prompt))}`
      : `${index + 1}. ScheduleWakeup with delaySeconds ${Math.max(60, Math.round((timer.dueAt - now) / 1000))}, prompt ${JSON.stringify(oneLine(timer.prompt))}`
  )
  return [
    `The account switch restarted Claude Code, which dropped this session's ${timers.length} timer(s). Re-create them first, exactly as listed, then go on:`,
    ...lines
  ].join('\n')
}
