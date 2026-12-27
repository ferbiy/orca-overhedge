// Overhedge: orcad reports its own bundle version (`0.1.0+<hash>`), and the CLI's out/package.json
// only the upstream base, so a server deb's fork self-update never knew its build. `orca serve`
// hands orcad the desktop package's version (`<ver>+overhedge.<n>.g<sha>`, the root package.json).
// See OVERHEDGE.md, "Fork self-update".
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseForkAppVersion } from '../../../../shared/overhedge-self-update/fork-release-selection'
import { OVERHEDGE_SERVE_APP_VERSION_ENV } from '../../../../shared/overhedge-self-update/self-update-contract'

/** Always sets the key: an empty value overrides one inherited from another install's terminal. */
export function overhedgeServeAppVersionEnv(appRoot: string): NodeJS.ProcessEnv {
  // Packaged, appRoot is app.asar.unpacked and the root package.json is in app.asar beside it (the
  // CLI runs as Electron's node, which reads app.asar); a source build has it in appRoot.
  const candidates = [
    join(dirname(appRoot), 'app.asar', 'package.json'),
    join(appRoot, 'package.json')
  ]
  for (const path of candidates) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
      const version =
        parsed && typeof parsed === 'object' && 'version' in parsed ? parsed.version : null
      if (typeof version === 'string' && parseForkAppVersion(version)) {
        return { [OVERHEDGE_SERVE_APP_VERSION_ENV]: version }
      }
    } catch {
      // Not there: try the next place, then hand nothing.
    }
  }
  return { [OVERHEDGE_SERVE_APP_VERSION_ENV]: '' }
}
