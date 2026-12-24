import { join } from 'node:path'

/** Where tools on this host put `<id>.json` and `<id>.progress.json`; `orca update-notices path` prints it. */
export function updateNoticesFolder(userDataPath: string): string {
  return join(userDataPath, 'update-notices')
}
