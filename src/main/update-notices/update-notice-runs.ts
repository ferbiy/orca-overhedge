import { randomUUID } from 'node:crypto'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../shared/workspace/identity/floating-workspace-id'
import {
  updateNoticeOutcome,
  UPDATE_NOTICE_ID,
  type UpdateNotice,
  type UpdateNoticeProgress,
  type UpdateNoticeRun,
  type UpdateNoticeStartResult,
  type UpdateNoticeTool
} from '../../shared/update-notices/update-notice-contract'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readProcessStartTimeMs } from '../runtime/agent-session/ownership/agent-session-process-identity-probe'
import type { UpdateNoticeFiles } from './update-notice-files'
import {
  readRunRecord,
  readText,
  writeRunFile,
  writeRunRecord,
  type RunRecord
} from './update-notice-run-record'
import { updateRunScript, updateRunTerminalCommand } from './update-notice-run-script'

export type UpdateRunTerminals = Pick<
  OrcaRuntimeService,
  'createTerminal' | 'closeTerminal' | 'resolveTerminalPane'
>

/** A busy host can take this long to bring a shell up. */
const START_GRACE_MS = 120_000
/** Process start times are rounded, and on Linux derived from the boot time. */
const START_CLOCK_SLACK_MS = 10_000

async function readInteger(path: string): Promise<number | null> {
  const text = (await readText(path))?.replace(/^\ufeff/, '').trim() ?? ''
  return /^-?\d+$/.test(text) ? Number(text) : null
}

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM'
  }
}

/** Without an init process (a container), a killed script keeps its pid for good. */
async function isZombie(pid: number): Promise<boolean> {
  const stat = process.platform === 'linux' ? await readText(`/proc/${pid}/stat`) : null
  return stat !== null && /^[ZX]/.test(stat.slice(stat.lastIndexOf(') ') + 2))
}

/** Runs of tools' update commands, kept as files so they read the same after Orca restarts. */
export class UpdateNoticeRuns {
  private readonly queue = new Map<string, Promise<void>>()

  constructor(
    readonly folder: string,
    private readonly files: UpdateNoticeFiles,
    private readonly now: () => number = Date.now
  ) {}

  async tools(terminals: UpdateRunTerminals): Promise<UpdateNoticeTool[]> {
    const notices = new Map((await this.files.notices()).map((notice) => [notice.id, notice]))
    const names = await readdir(this.folder).catch(() => [])
    const runIds = names.flatMap((name) => {
      const id = name.endsWith('.json') ? name.slice(0, -'.json'.length) : ''
      return UPDATE_NOTICE_ID.test(id) ? [id] : []
    })
    const ids = [...new Set([...notices.keys(), ...runIds])].sort()
    const tools = await Promise.all(
      ids.map((id) => this.serialized(id, () => this.tool(id, notices.get(id) ?? null, terminals)))
    )
    return tools.filter((tool) => tool !== null)
  }

  start(
    seen: { id: string; available: string; command: readonly string[] },
    terminals: UpdateRunTerminals
  ): Promise<UpdateNoticeStartResult> {
    return this.serialized(seen.id, async () => {
      const notice = await this.files.notice(seen.id)
      if (
        !notice?.command ||
        !notice.updateAvailable ||
        notice.available !== seen.available ||
        JSON.stringify(notice.command) !== JSON.stringify(seen.command)
      ) {
        return {
          ok: false,
          reason: 'changed',
          message: 'This update changed since it was shown. Look at it again before you start it.'
        }
      }
      const previous = await this.settled(seen.id)
      if (previous && !previous.ended) {
        return { ok: false, reason: 'running', message: 'This update is already running.' }
      }
      if (previous) {
        await this.remove(previous, terminals)
      }
      return this.launch(notice, notice.command, terminals)
    })
  }

  dismiss(id: string, runId: string, terminals: UpdateRunTerminals): Promise<boolean> {
    return this.serialized(id, async () => {
      const record = await this.settled(id)
      if (!record?.ended || record.runId !== runId) {
        return false
      }
      await this.remove(record, terminals)
      return true
    })
  }

  private serialized<T>(id: string, run: () => Promise<T>): Promise<T> {
    return runKeyedSerializedOperation(this.queue, id, run)
  }

  private async launch(
    notice: UpdateNotice,
    command: readonly string[],
    terminals: UpdateRunTerminals
  ): Promise<UpdateNoticeStartResult> {
    const record: RunRecord = {
      runId: randomUUID(),
      startedAt: this.now(),
      notice,
      terminal: null,
      ended: null
    }
    const paths = this.paths(record.runId)
    try {
      await mkdir(this.folder, { recursive: true, mode: 0o700 })
      await writeRunFile(paths.script, updateRunScript(command, paths))
      await writeRunRecord(this.folder, record)
      const terminal = await terminals.createTerminal(`id:${FLOATING_TERMINAL_WORKTREE_ID}`, {
        command: updateRunTerminalCommand(paths.script),
        title: notice.name,
        presentation: 'background',
        wslUserAct: true
      })
      record.terminal = {
        handle: terminal.handle,
        paneKey: terminal.paneKey ?? null,
        ptyId: terminal.ptyId ?? null
      }
      await writeRunRecord(this.folder, record)
      return { ok: true, runId: record.runId }
    } catch (error) {
      await this.remove(record, terminals)
      return {
        ok: false,
        reason: 'failed',
        message: error instanceof Error ? error.message : String(error)
      }
    }
  }

  private async tool(
    id: string,
    notice: UpdateNotice | null,
    terminals: UpdateRunTerminals
  ): Promise<UpdateNoticeTool | null> {
    const record = await this.settled(id)
    const shown = notice ?? record?.notice
    if (!shown) {
      return null
    }
    return { ...shown, run: record ? await this.view(record, terminals) : null }
  }

  private async view(record: RunRecord, terminals: UpdateRunTerminals): Promise<UpdateNoticeRun> {
    const running = record.ended ? null : await this.progress(record)
    return {
      runId: record.runId,
      version: record.notice.available,
      startedAt: record.startedAt,
      outcome: record.ended?.outcome ?? 'running',
      exitCode: record.ended?.exitCode ?? null,
      progress: record.ended
        ? record.ended.progress
        : running && { step: running.step, steps: running.steps, label: running.label },
      manualSteps: record.ended?.manualSteps ?? [],
      terminal: this.terminal(record, terminals)
    }
  }

  /** Handles are minted anew after a restart; the pane keeps its key. */
  private terminal(record: RunRecord, terminals: UpdateRunTerminals): UpdateNoticeRun['terminal'] {
    if (!record.terminal) {
      return null
    }
    const { handle, paneKey, ptyId } = record.terminal
    try {
      const pane = paneKey ? terminals.resolveTerminalPane(paneKey) : null
      return pane ? { handle: pane.handle, ptyId: pane.ptyId ?? ptyId } : { handle, ptyId }
    } catch {
      return { handle, ptyId }
    }
  }

  /** The run's record, with its end written down the first time anyone sees that it ended. */
  private async settled(id: string): Promise<RunRecord | null> {
    const record = await readRunRecord(this.folder, id)
    if (!record || record.ended) {
      return record
    }
    const paths = this.paths(record.runId)
    let exitCode = await readInteger(paths.exit)
    const alive = exitCode === null && (await this.alive(record, paths.pid))
    if (exitCode === null && !alive) {
      // It may have ended between the two reads.
      exitCode = await readInteger(paths.exit)
    }
    const progress = await this.progress(record)
    const outcome = updateNoticeOutcome({ exitCode, alive, progress })
    if (outcome === 'running') {
      return record
    }
    const notice = await this.files.notice(id)
    const ended: RunRecord = {
      ...record,
      ended: {
        outcome,
        exitCode,
        progress: progress && {
          step: progress.step,
          steps: progress.steps,
          label: progress.label
        },
        manualSteps:
          outcome === 'action-required'
            ? (progress?.manualSteps ?? notice?.manualSteps ?? record.notice.manualSteps ?? [])
            : []
      }
    }
    await writeRunRecord(this.folder, ended)
    return ended
  }

  /** This run's own progress: a file from an earlier run is older than its start. */
  private async progress(record: RunRecord): Promise<UpdateNoticeProgress | null> {
    const progress = await this.files.progress(record.notice.id)
    // `date` in a shell script writes whole seconds.
    const startedAt = Math.floor(record.startedAt / 1_000) * 1_000
    return progress && Date.parse(progress.updatedAt) >= startedAt ? progress : null
  }

  private async alive(record: RunRecord, pidFile: string): Promise<boolean> {
    const pid = await readInteger(pidFile)
    if (pid === null) {
      return this.now() - record.startedAt < START_GRACE_MS
    }
    if (pid <= 0 || !processExists(pid) || (await isZombie(pid).catch(() => false))) {
      return false
    }
    const startedAt = await readProcessStartTimeMs(pid).catch(() => null)
    // Outside this window another process took over the number.
    return (
      startedAt === null ||
      (startedAt >= record.startedAt - START_CLOCK_SLACK_MS &&
        startedAt <= record.startedAt + START_GRACE_MS + START_CLOCK_SLACK_MS)
    )
  }

  private async remove(record: RunRecord, terminals: UpdateRunTerminals): Promise<void> {
    const terminal = this.terminal(record, terminals)
    if (terminal) {
      // The person may have closed it already.
      await terminals.closeTerminal(terminal.handle).catch(() => {})
    }
    const { script, pid, exit } = this.paths(record.runId)
    for (const path of [join(this.folder, `${record.notice.id}.json`), script, pid, exit]) {
      await rm(path, { force: true })
    }
  }

  private paths(runId: string): { script: string; pid: string; exit: string } {
    const extension = process.platform === 'win32' ? 'ps1' : 'sh'
    return {
      script: join(this.folder, `${runId}.${extension}`),
      pid: join(this.folder, `${runId}.pid`),
      exit: join(this.folder, `${runId}.exit`)
    }
  }
}
