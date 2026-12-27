import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { UPDATE_NOTICE_ID } from '../../shared/update-notices/update-notice-contract'
import { readRunRecord } from './update-notice-run-record'
import type { UpdateRunPaths } from './update-notice-run-script'

/** A run being started right now has a script before it has a record. */
const LEFTOVER_AGE_MS = 10 * 60_000
const RUN_FILE =
  /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(?:sh|ps1|pid|exit|exit\.tmp|progress)$/

export function updateRunPaths(folder: string, runId: string): UpdateRunPaths {
  const extension = process.platform === 'win32' ? 'ps1' : 'sh'
  return {
    script: join(folder, `${runId}.${extension}`),
    pid: join(folder, `${runId}.pid`),
    exit: join(folder, `${runId}.exit`),
    progress: join(folder, `${runId}.progress`)
  }
}

export async function removeRunFiles(folder: string, id: string, runId: string): Promise<void> {
  const paths = updateRunPaths(folder, runId)
  for (const path of [join(folder, `${id}.json`), ...Object.values(paths), `${paths.exit}.tmp`]) {
    await rm(path, { force: true })
  }
}

/** Ids of the tools with a run on record. */
export async function recordedRunIds(folder: string): Promise<string[]> {
  const names = await readdir(folder).catch(() => [])
  return names.flatMap((name) => {
    const id = name.endsWith('.json') ? name.slice(0, -'.json'.length) : ''
    return UPDATE_NOTICE_ID.test(id) ? [id] : []
  })
}

/** Removes what a crash or a damaged record left behind. */
export async function sweepRunFiles(folder: string): Promise<void> {
  const names = await readdir(folder).catch(() => [])
  const leftovers = names.filter((name) => RUN_FILE.test(name))
  if (leftovers.length === 0) {
    return
  }
  const ids = await recordedRunIds(folder)
  const records = await Promise.all(ids.map((id) => readRunRecord(folder, id)))
  const known = new Set(records.map((record) => record?.runId))
  for (const name of leftovers) {
    const path = join(folder, name)
    if (
      !known.has(RUN_FILE.exec(name)?.[1]) &&
      Date.now() - (await stat(path)).mtimeMs > LEFTOVER_AGE_MS
    ) {
      await rm(path, { force: true })
    }
  }
}
