import { constants } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type * as z from 'zod'
import {
  UPDATE_NOTICE_ID,
  UpdateNoticeFileSchema,
  UpdateNoticeProgressSchema,
  type UpdateNotice,
  type UpdateNoticeProgress
} from '../../shared/update-notices/update-notice-contract'

const MAX_FILE_BYTES = 64 * 1024
const MAX_TOOLS = 50
const NOTICE_FILE = /^([a-z0-9][a-z0-9_-]*)\.json$/

class RefusedFile extends Error {}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

/** Windows has no uid or mode here; the profile folder's own access list protects these files. */
function refuseForeign(stats: { uid: number; mode: number }, what: string): void {
  if (process.platform === 'win32') {
    return
  }
  if (stats.uid !== process.getuid?.()) {
    throw new RefusedFile(`${what} belongs to another user`)
  }
  if ((stats.mode & 0o022) !== 0) {
    throw new RefusedFile(`${what} is writable by its group or others (use chmod go-w)`)
  }
}

/** An absolute path is never a shell's own word, such as `exec`, and never depends on Orca's PATH. */
function isAbsoluteProgram(program: string): boolean {
  return process.platform === 'win32'
    ? /^(?:[a-z]:[\\/]|\\\\[^\\/])/i.test(program)
    : program.startsWith('/')
}

/** Checks the opened file, not its path, so it can't be swapped in between. */
async function readOwnFile(path: string): Promise<string> {
  // A link is refused as it opens; O_NONBLOCK keeps a named pipe from holding the open.
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
  if (process.platform === 'win32' && (await lstat(path)).isSymbolicLink()) {
    throw new RefusedFile('it is a link')
  }
  const handle = await open(path, flags).catch((error: unknown) => {
    throw error instanceof Error && 'code' in error && error.code === 'ELOOP'
      ? new RefusedFile('it is a link')
      : error
  })
  try {
    const stats = await handle.stat()
    if (!stats.isFile()) {
      throw new RefusedFile('it is not a regular file')
    }
    refuseForeign(stats, 'it')
    if (stats.size > MAX_FILE_BYTES) {
      throw new RefusedFile(`it is larger than ${MAX_FILE_BYTES} bytes`)
    }
    return await handle.readFile('utf8')
  } finally {
    await handle.close()
  }
}

function parse<T>(schema: z.ZodType<T>, text: string): T {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new RefusedFile('it is not JSON')
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new RefusedFile(`${issue?.path.join('.') || 'it'}: ${issue?.message ?? 'invalid'}`)
  }
  return parsed.data
}

/** Reads tools' files from one folder; a refused file counts as absent and is logged once per reason. */
export class UpdateNoticeFiles {
  private readonly logged = new Map<string, string>()

  constructor(
    readonly folder: string,
    private readonly log: (message: string) => void = (message) => console.warn(message)
  ) {}

  async notices(): Promise<UpdateNotice[]> {
    const names = await this.read(this.folder, async () => {
      await this.checkFolder()
      return readdir(this.folder)
    })
    const ids = (names ?? []).flatMap((name) => NOTICE_FILE.exec(name)?.[1] ?? []).sort()
    const notices = await Promise.all(ids.slice(0, MAX_TOOLS).map((id) => this.notice(id)))
    return notices.filter((notice) => notice !== null)
  }

  notice(id: string): Promise<UpdateNotice | null> {
    const path = join(this.folder, `${id}.json`)
    return this.read(path, async () => {
      await this.checkFolder()
      const { schema: _schema, ...notice } = parse(UpdateNoticeFileSchema, await readOwnFile(path))
      if (notice.id !== id || !UPDATE_NOTICE_ID.test(id)) {
        throw new RefusedFile(`its id must match the file name (${id})`)
      }
      if (notice.command?.[0] !== undefined && !isAbsoluteProgram(notice.command[0])) {
        throw new RefusedFile('command: the program must be an absolute path')
      }
      return notice
    })
  }

  progressPath(id: string): string {
    return join(this.folder, `${id}.progress.json`)
  }

  /** `path` is the tool's own file, or a run's copy of it. */
  progress(path: string): Promise<UpdateNoticeProgress | null> {
    return this.read(path, async () => {
      await this.checkFolder().catch((error: unknown) => {
        // A run's copy outlives the folder.
        if (!isMissing(error)) {
          throw error
        }
      })
      return parse(UpdateNoticeProgressSchema, await readOwnFile(path))
    })
  }

  private async checkFolder(): Promise<void> {
    const stats = await lstat(this.folder)
    if (!stats.isDirectory()) {
      throw new RefusedFile('the folder is a link or not a folder')
    }
    refuseForeign(stats, 'the folder')
  }

  private async read<T>(path: string, load: () => Promise<T>): Promise<T | null> {
    try {
      const value = await load()
      this.logged.delete(path)
      return value
    } catch (error) {
      if (!isMissing(error)) {
        const reason = error instanceof Error ? error.message : String(error)
        if (this.logged.get(path) !== reason) {
          this.logged.set(path, reason)
          this.log(`[update-notices] ignored ${path}: ${reason}`)
        }
      }
      return null
    }
  }
}
