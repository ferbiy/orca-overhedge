import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import {
  UPDATE_NOTICE_ID,
  type UpdateNotice
} from '../../shared/update-notices/update-notice-contract'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'

const RecordSchema = lazyZodSchema(() =>
  z.object({
    runId: z.uuid(),
    startedAt: z.number(),
    /** The notice as it was at the click, for a tool that removes its file while updating. */
    notice: z.object({
      id: z.string().regex(UPDATE_NOTICE_ID),
      name: z.string(),
      installed: z.string(),
      available: z.string(),
      updateAvailable: z.boolean(),
      important: z.boolean(),
      notes: z.string(),
      releaseUrl: z.string().optional(),
      command: z.array(z.string()).optional(),
      manualSteps: z.array(z.string()).optional()
    }),
    terminal: z
      .object({ handle: z.string(), paneKey: z.string().nullable(), ptyId: z.string().nullable() })
      .nullable(),
    /** Set once it left an exit code, so a later file can't change what the person is shown. */
    ended: z
      .object({
        outcome: z.enum(['succeeded', 'action-required', 'failed']),
        exitCode: z.number().nullable(),
        reason: z.string().optional(),
        progress: z.object({ step: z.number(), steps: z.number(), label: z.string() }).nullable(),
        manualSteps: z.array(z.string())
      })
      .nullable(),
    /** The tool offered another version since it ended, so there is nothing left to show. */
    superseded: z.boolean().optional()
  })
)
export type RunRecord = z.infer<typeof RecordSchema>

/** For a tool that removed its notice while updating: what the click knew, brought up to date. */
export function noticeAfter({ notice, ended }: RunRecord): UpdateNotice {
  const { command: _command, ...rest } = notice
  const installed = ended && ended.outcome !== 'failed' ? notice.available : notice.installed
  return { ...rest, installed, updateAvailable: false }
}

export async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
}

export async function readRunRecord(folder: string, id: string): Promise<RunRecord | null> {
  const text = await readText(join(folder, `${id}.json`))
  if (text === null) {
    return null
  }
  try {
    const record = RecordSchema.safeParse(JSON.parse(text))
    return record.success && record.data.notice.id === id ? record.data : null
  } catch {
    return null
  }
}

export function writeRunFile(path: string, text: string): Promise<void> {
  return writeFileDurable(durableWriteTempPath(path), path, text, 0o600)
}

export function writeRunRecord(folder: string, record: RunRecord): Promise<void> {
  return writeRunFile(
    join(folder, `${record.notice.id}.json`),
    `${JSON.stringify(record, null, 2)}\n`
  )
}
