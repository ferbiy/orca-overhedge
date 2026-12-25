// Overhedge: the two self-update settings, per host, in `<userData>/overhedge-self-update.json`
// (kept out of upstream's settings so a re-port never has to merge them). Checks on, auto-install off.
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

export const SELF_UPDATE_PREFS_FILE = 'overhedge-self-update.json'

export type SelfUpdatePrefs = { checkEnabled: boolean; autoInstall: boolean }

export const DEFAULT_SELF_UPDATE_PREFS: SelfUpdatePrefs = { checkEnabled: true, autoInstall: false }

const PrefsShape = lazyZodSchema(() =>
  z.looseObject({ checkEnabled: z.boolean().optional(), autoInstall: z.boolean().optional() })
)

export async function readSelfUpdatePrefs(userData: string | null): Promise<SelfUpdatePrefs> {
  if (!userData) {
    return DEFAULT_SELF_UPDATE_PREFS
  }
  try {
    const parsed = PrefsShape.safeParse(
      JSON.parse(await readFile(join(userData, SELF_UPDATE_PREFS_FILE), 'utf8'))
    )
    return parsed.success
      ? { ...DEFAULT_SELF_UPDATE_PREFS, ...parsed.data }
      : DEFAULT_SELF_UPDATE_PREFS
  } catch {
    return DEFAULT_SELF_UPDATE_PREFS
  }
}

export async function writeSelfUpdatePrefs(
  userData: string,
  prefs: SelfUpdatePrefs
): Promise<void> {
  const path = join(userData, SELF_UPDATE_PREFS_FILE)
  const temp = `${path}.${process.pid}.tmp`
  await writeFile(temp, `${JSON.stringify(prefs, null, 2)}\n`, 'utf8')
  await rename(temp, path)
}
