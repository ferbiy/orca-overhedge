import { mkdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { updateNoticesFolder } from '#shared/update-notices/update-notice-folder'
import type { UpdateNoticeSnapshot } from '#shared/update-notices/update-notice-contract'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'
import { UpdateNoticeFiles } from './update-notice-files'
import type { UpdateRunTerminals } from './update-notice-run-terminal'
import { UpdateNoticeRuns } from './update-notice-runs'

/** Polled: an open directory watch can freeze the main process on macOS. */
const FOLDER_CHECK_MS = 500
/** Covers a file that was written in place, which leaves its folder's time alone. */
const IDLE_READ_MS = 30_000
const RUNNING_READ_MS = 1_000

/** This host's notices and runs, re-read for its listeners as the files change. */
export class UpdateNoticeService {
  readonly runs: UpdateNoticeRuns
  private readonly listeners = new Set<(snapshot: UpdateNoticeSnapshot) => void>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private readDueAt = 0
  private folderChangedAt = 0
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
      this.readDueAt =
        performance.now() + (this.again ? 0 : running ? RUNNING_READ_MS : IDLE_READ_MS)
      this.scheduleCheck(this.again ? 0 : FOLDER_CHECK_MS)
      this.again = false
    }
  }

  private scheduleCheck(ms: number): void {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.listeners.size > 0) {
      this.timer = setTimeout(() => void this.check(), ms)
      this.timer.unref?.()
    }
  }

  /** Reads the files only when the folder changed since the last check, or a read is due. */
  private async check(): Promise<void> {
    const changedAt = await this.readFolderChangedAt()
    if (changedAt !== this.folderChangedAt || performance.now() >= this.readDueAt) {
      this.folderChangedAt = changedAt
      await this.publish()
    } else {
      this.scheduleCheck(FOLDER_CHECK_MS)
    }
  }

  private async readFolderChangedAt(): Promise<number> {
    try {
      return (await stat(this.folder)).mtimeMs
    } catch {
      // Tools write into this folder, so it has to exist before they do.
      await mkdir(this.folder, { recursive: true, mode: 0o700 }).catch(() => undefined)
      return 0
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
