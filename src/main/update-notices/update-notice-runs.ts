import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../shared/workspace/identity/floating-workspace-id'
import {
  updateNoticeEnd,
  type UpdateNotice,
  type UpdateNoticeProgress,
  type UpdateNoticeRun,
  type UpdateNoticeStartResult,
  type UpdateNoticeTool
} from '../../shared/update-notices/update-notice-contract'
import type { UpdateNoticeFiles } from './update-notice-files'
import {
  recordedRunIds,
  removeRunFiles,
  sweepRunFiles,
  updateRunPaths
} from './update-notice-run-files'
import { readExitCode, START_GRACE_MS, updateRunAlive } from './update-notice-run-process'
import {
  readRunRecord,
  writeRunFile,
  writeRunRecord,
  type RunRecord
} from './update-notice-run-record'
import {
  updateCommandProblem,
  updateRunScript,
  updateRunTerminalCommand
} from './update-notice-run-script'
import {
  runTerminal,
  runTerminalConnected,
  type UpdateRunTerminals
} from './update-notice-run-terminal'
import { errorMessage } from '../../shared/errors/error-message'

/** For a tool that removed its notice while updating: what the click knew, brought up to date. */
function noticeAfter({ notice, ended }: RunRecord): UpdateNotice {
  const { command: _command, ...rest } = notice
  const installed = ended && ended.outcome !== 'failed' ? notice.available : notice.installed
  return { ...rest, installed, updateAvailable: false }
}

/** Runs of tools' update commands, kept as files so they read the same after Orca restarts. */
export class UpdateNoticeRuns {
  private readonly queue = new Map<string, Promise<void>>()
  private readonly logged = new Map<string, string>()
  private swept: Promise<void> | undefined

  constructor(
    readonly folder: string,
    private readonly files: UpdateNoticeFiles,
    private readonly now: () => number = Date.now
  ) {}

  async tools(terminals: UpdateRunTerminals): Promise<UpdateNoticeTool[]> {
    const notices = new Map((await this.files.notices()).map((notice) => [notice.id, notice]))
    const ids = [...new Set([...notices.keys(), ...(await recordedRunIds(this.folder))])].sort()
    const tools = await Promise.all(
      ids.map((id) =>
        this.serialized(id, () => this.tool(id, notices.get(id) ?? null, terminals)).catch(
          (error: unknown) => {
            this.logOnce(id, error)
            return null
          }
        )
      )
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
      if (updateCommandProblem(notice.command)) {
        return {
          ok: false,
          reason: 'failed',
          message: 'Orca cannot run this command exactly as written on Windows.'
        }
      }
      const previous = await this.settled(seen.id, terminals)
      if (previous && !previous.ended) {
        return { ok: false, reason: 'running', message: 'This update is already running.' }
      }
      if (previous) {
        await this.remove(previous, terminals)
      }
      return this.launch(notice, notice.command, terminals)
    })
  }

  /** Types an answer the command offers right now; false when it no longer does. */
  choose(
    id: string,
    runId: string,
    input: string,
    terminals: UpdateRunTerminals
  ): Promise<boolean> {
    return this.serialized(id, async () => {
      const record = await this.settled(id, terminals)
      if (!record || record.ended || record.runId !== runId) {
        return false
      }
      const progress = await this.progress(record, this.files.progressPath(id))
      const terminal = runTerminal(record, terminals)
      if (!terminal || !progress?.choices?.some((choice) => choice.input === input)) {
        return false
      }
      const sent = await terminals.sendTerminal(
        terminal.handle,
        { text: input, enter: true },
        { inputKind: 'driving' }
      )
      return sent.accepted
    })
  }

  dismiss(id: string, runId: string, terminals: UpdateRunTerminals): Promise<boolean> {
    return this.serialized(id, async () => {
      const record = await this.settled(id, terminals)
      if (!record?.ended || record.runId !== runId) {
        return false
      }
      await this.remove(record, terminals)
      return true
    })
  }

  private async serialized<T>(id: string, run: () => Promise<T>): Promise<T> {
    this.swept ??= sweepRunFiles(this.folder).catch((error: unknown) => this.logOnce('', error))
    await this.swept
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
    const paths = updateRunPaths(this.folder, record.runId)
    try {
      await mkdir(this.folder, { recursive: true, mode: 0o700 })
      await writeRunFile(
        paths.script,
        updateRunScript(command, this.files.progressPath(notice.id), paths)
      )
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
        message: errorMessage(error)
      }
    }
  }

  private async tool(
    id: string,
    notice: UpdateNotice | null,
    terminals: UpdateRunTerminals
  ): Promise<UpdateNoticeTool | null> {
    const record = await this.settled(id, terminals)
    const superseded = record?.ended != null && (await this.superseded(record, notice))
    const run = record && !superseded ? record : null
    if (!notice) {
      return run && { ...noticeAfter(run), run: await this.view(run, terminals) }
    }
    const commandProblem = notice.command && updateCommandProblem(notice.command)
    return {
      ...notice,
      ...(commandProblem ? { commandProblem } : {}),
      run: run && (await this.view(run, terminals))
    }
  }

  /** An ended run is history once the tool offers another version, unless it left steps to do. */
  private async superseded(record: RunRecord, notice: UpdateNotice | null): Promise<boolean> {
    if (record.ended?.outcome === 'action-required') {
      return false
    }
    if (
      !record.superseded &&
      notice?.updateAvailable &&
      notice.available !== record.notice.available
    ) {
      record.superseded = true
      await this.save(record)
    }
    return record.superseded === true
  }

  private async view(record: RunRecord, terminals: UpdateRunTerminals): Promise<UpdateNoticeRun> {
    const running = record.ended
      ? null
      : await this.progress(record, this.files.progressPath(record.notice.id))
    return {
      runId: record.runId,
      version: record.notice.available,
      startedAt: record.startedAt,
      outcome: record.ended?.outcome ?? 'running',
      exitCode: record.ended?.exitCode ?? null,
      progress: record.ended
        ? record.ended.progress
        : running && { step: running.step, steps: running.steps, label: running.label },
      ...(running?.choices ? { choices: running.choices } : {}),
      manualSteps: record.ended?.manualSteps ?? [],
      terminal: runTerminal(record, terminals)
    }
  }

  /**
   * The run's record, with its end. An exit code is final and written down; without one the run only
   * looks ended (a slow shell, a closed terminal), so each read works it out again.
   */
  private async settled(id: string, terminals: UpdateRunTerminals): Promise<RunRecord | null> {
    const record = await readRunRecord(this.folder, id)
    if (!record || record.ended) {
      return record
    }
    const paths = updateRunPaths(this.folder, record.runId)
    let exitCode = await readExitCode(paths.exit)
    if (exitCode === null) {
      if (await this.alive(record, paths.pid, terminals)) {
        return record
      }
      // It may have ended between the two reads.
      exitCode = await readExitCode(paths.exit)
    }
    const progress = await this.progress(
      record,
      exitCode === null ? this.files.progressPath(id) : paths.progress
    )
    const notice = await this.files.notice(id)
    const noticeSteps =
      (notice?.available === record.notice.available ? notice.manualSteps : undefined) ??
      record.notice.manualSteps ??
      []
    const ended: RunRecord = {
      ...record,
      ended: {
        ...updateNoticeEnd({ exitCode, progress, noticeSteps }),
        exitCode,
        progress: progress && {
          step: progress.step,
          steps: progress.steps,
          label: progress.label
        }
      }
    }
    await this.save(ended)
    return ended
  }

  /** What is shown doesn't wait for the disk: the run's own files still say the same. */
  private async save(record: RunRecord): Promise<void> {
    const ended = record.ended?.exitCode === null ? null : record.ended
    if (ended || record.superseded) {
      await writeRunRecord(this.folder, { ...record, ended }).catch((error: unknown) =>
        this.logOnce(record.notice.id, error)
      )
    }
  }

  private logOnce(id: string, error: unknown): void {
    const reason = errorMessage(error)
    if (this.logged.get(id) !== reason) {
      this.logged.set(id, reason)
      console.warn(`[update-notices] could not read or save the run of ${id || 'any tool'}:`, error)
    }
  }

  /** This run's own progress: a file from an earlier run is older than its start. */
  private async progress(record: RunRecord, path: string): Promise<UpdateNoticeProgress | null> {
    const progress = await this.files.progress(path)
    // `date` in a shell script writes whole seconds.
    const startedAt = Math.floor(record.startedAt / 1_000) * 1_000
    return progress && Date.parse(progress.updatedAt) >= startedAt ? progress : null
  }

  private async alive(
    record: RunRecord,
    pidFile: string,
    terminals: UpdateRunTerminals
  ): Promise<boolean> {
    const alive = await updateRunAlive(pidFile, record.startedAt)
    if (alive !== null) {
      return alive
    }
    if (this.now() - record.startedAt < START_GRACE_MS) {
      return true
    }
    // The shell may still be waiting for the person, before it reaches the script.
    return runTerminalConnected(record, terminals)
  }

  private async remove(record: RunRecord, terminals: UpdateRunTerminals): Promise<void> {
    const terminal = runTerminal(record, terminals)
    if (terminal) {
      // The person may have closed it already.
      await terminals.closeTerminal(terminal.handle).catch(() => {})
    }
    await removeRunFiles(this.folder, record.notice.id, record.runId)
  }
}
