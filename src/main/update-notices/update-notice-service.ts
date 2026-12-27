import { watch, type FSWatcher } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { updateNoticesFolder } from '../../shared/update-notices/update-notice-folder'
import type { UpdateNoticeSnapshot } from '../../shared/update-notices/update-notice-contract'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'
import { UpdateNoticeFiles } from './update-notice-files'
import type { UpdateRunTerminals } from './update-notice-run-terminal'
import { UpdateNoticeRuns } from './update-notice-runs'

const SETTLE_MS = 100
/** Covers a watch the system dropped, and a folder that was replaced. */
const IDLE_READ_MS = 30_000
const RUNNING_READ_MS = 1_000

/** This host's notices and runs, re-read for its listeners as the files change. */
export class UpdateNoticeService {
  readonly runs: UpdateNoticeRuns
  private readonly listeners = new Set<(snapshot: UpdateNoticeSnapshot) => void>()
  private watcher: FSWatcher | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private dueAt = 0
  private terminals: UpdateRunTerminals | null = null
  private last = ''
  private reading = false
  private again = false

  constructor(
    private readonly folder: string,
    runsFolder: string
  ) {
    this.runs = new UpdateNoticeRuns(runsFolder, new UpdateNoticeFiles(folder))
  }

  async snapshot(terminals: UpdateRunTerminals): Promise<UpdateNoticeSnapshot> {
    return { tools: await this.runs.tools(terminals) }
  }

  subscribe(
    terminals: UpdateRunTerminals,
    listener: (snapshot: UpdateNoticeSnapshot) => void
  ): () => void {
    this.terminals = terminals
    this.listeners.add(listener)
    // Everyone gets the next frame, so a new listener has one without a read of its own.
    this.last = ''
    void this.watch()
    void this.publish()
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) {
        clearTimeout(this.timer)
        this.timer = undefined
      }
    }
  }

  /** Reads now and tells the listeners when something they were shown changed. */
  async publish(): Promise<void> {
    if (this.reading) {
      this.again = true
      return
    }
    if (!this.terminals || this.listeners.size === 0) {
      return
    }
    this.reading = true
    let running = false
    try {
      const snapshot = await this.snapshot(this.terminals)
      running = snapshot.tools.some((tool) => tool.run?.outcome === 'running')
      const text = JSON.stringify(snapshot)
      if (text !== this.last) {
        this.last = text
        for (const listener of this.listeners) {
          listener(snapshot)
        }
      }
    } catch (error) {
      console.warn('[update-notices] could not read the notices', error)
    } finally {
      this.reading = false
      this.schedule(this.again ? 0 : running ? RUNNING_READ_MS : IDLE_READ_MS)
      this.again = false
    }
  }

  /** Never puts an earlier read off, or a tool that keeps writing would stop them all. */
  private schedule(ms: number): void {
    const dueAt = performance.now() + ms
    if (this.timer && this.dueAt <= dueAt) {
      return
    }
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.listeners.size > 0) {
      this.dueAt = dueAt
      this.timer = setTimeout(() => {
        this.timer = undefined
        void this.watch()
        void this.publish()
      }, ms)
      this.timer.unref?.()
    }
  }

  // Kept for the process's life: closing a directory watch on macOS can block for seconds.
  private async watch(): Promise<void> {
    if (this.watcher) {
      return
    }
    try {
      await mkdir(this.folder, { recursive: true, mode: 0o700 })
      if (this.watcher) {
        return
      }
      const watcher = watch(this.folder, { persistent: false }, () => this.schedule(SETTLE_MS))
      watcher.on('error', () => {
        this.watcher = null
      })
      this.watcher = watcher
    } catch {
      // The timed reads still find changes.
    }
  }
}

let service: UpdateNoticeService | null = null

export function updateNoticeService(): UpdateNoticeService {
  const userData = getCanonicalUserDataPath()
  service ??= new UpdateNoticeService(
    updateNoticesFolder(userData),
    join(userData, 'update-notice-runs')
  )
  return service
}
