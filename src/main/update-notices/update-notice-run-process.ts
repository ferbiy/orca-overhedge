import { readProcessStartTimeMs } from '../runtime/agent-session/ownership/agent-session-process-identity-probe'
import { readText } from './update-notice-run-record'

/** A busy host can take this long to bring a shell up. */
export const START_GRACE_MS = 120_000
/** Process start times are rounded. */
const START_CLOCK_SLACK_MS = 10_000

async function readLines(path: string): Promise<string[]> {
  return ((await readText(path)) ?? '').replace(/^\ufeff/, '').split(/\r?\n/)
}

function integer(text: string | undefined): number | null {
  return /^-?\d+$/.test(text?.trim() ?? '') ? Number(text) : null
}

export async function readExitCode(path: string): Promise<number | null> {
  return integer((await readLines(path))[0])
}

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM'
  }
}

/** Boot and start ticks, unlike a start time, don't move when the clock is set. */
async function linuxProcess(pid: number): Promise<{ ended: boolean; identity: string } | null> {
  try {
    const stat = (await readText(`/proc/${pid}/stat`)) ?? ''
    const boot = (await readText('/proc/sys/kernel/random/boot_id')) ?? ''
    const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ')
    // Without an init process (a container), a killed script stays a zombie for good.
    return { ended: /^[ZX]?$/.test(fields[0] ?? ''), identity: `${boot.trim()} ${fields[19]}` }
  } catch {
    return null
  }
}

/** Whether the script that wrote this pid file still runs; null while there is no such file. */
export async function updateRunAlive(pidFile: string, startedAt: number): Promise<boolean | null> {
  const [first, identity] = await readLines(pidFile)
  const pid = integer(first)
  if (pid === null) {
    return null
  }
  if (pid <= 0 || !processExists(pid)) {
    return false
  }
  if (process.platform === 'linux') {
    const found = await linuxProcess(pid)
    return found === null || (!found.ended && (!identity || identity === found.identity))
  }
  const processStart = await readProcessStartTimeMs(pid).catch(() => null)
  // Outside this window another process took over the number.
  return (
    processStart === null ||
    (processStart >= startedAt - START_CLOCK_SLACK_MS &&
      processStart <= startedAt + START_GRACE_MS + START_CLOCK_SLACK_MS)
  )
}
