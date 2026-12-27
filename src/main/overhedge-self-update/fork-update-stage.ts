// Overhedge: stages a verified build for the swap helper. macOS: download the zip, check it against
// SHA256SUMS, unpack it with ditto, check the bundle, delete the zip. AppImage: download, check,
// make it executable. Nothing outside the staging folder changes until the helper runs.
import { runProcess } from '@orca/process-host'
import { access, chmod, constants, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  ForkRelease,
  ForkReleaseAsset
} from '../../shared/overhedge-self-update/fork-release-selection'
import { downloadVerified, expectedSha256 } from './fork-update-download'
import {
  FORK_UPDATE_SWAP_SCRIPT,
  forkSwapArgs,
  type ForkSwapInput
} from './fork-update-swap-script'
import type { StagedForkUpdate } from './self-update-installer-slot'

export type ForkUpdateTarget = {
  mode: 'mac' | 'appimage'
  current: string
  stagingRoot: string
}

async function assertWritable(path: string, what: string): Promise<void> {
  try {
    await access(path, constants.W_OK)
  } catch {
    throw new Error(`Orca cannot write to ${what} (${path}), so it cannot replace itself there.`)
  }
}

async function unpackMacZip(zip: string, into: string): Promise<string> {
  const result = await runProcess({
    program: '/usr/bin/ditto',
    args: ['-x', '-k', zip, into],
    cwd: dirname(zip),
    env: process.env,
    timeoutMs: 10 * 60_000
  })
  if (result.code !== 0) {
    throw new Error(`Unpacking the zip failed: ${result.stderr.trim() || `exit ${result.code}`}`)
  }
  const apps = (await readdir(into)).filter((name) => name.endsWith('.app'))
  if (apps.length !== 1) {
    throw new Error(`The zip holds ${apps.length} apps, expected one.`)
  }
  const bundle = join(into, apps[0])
  await stat(join(bundle, 'Contents', 'Info.plist'))
  await stat(join(bundle, 'Contents', 'MacOS'))
  return bundle
}

export async function stageForkUpdate(input: {
  target: ForkUpdateTarget
  release: ForkRelease
  asset: ForkReleaseAsset
  onProgress: (phase: 'downloading' | 'verifying', percent: number) => void
  log: (line: string) => void
}): Promise<StagedForkUpdate> {
  const { target, release, asset, onProgress, log } = input
  await assertWritable(dirname(target.current), 'the folder that holds Orca')
  await assertWritable(target.current, 'the installed Orca')
  // One staged build at a time: an older download is useless once a newer one is on offer.
  await rm(target.stagingRoot, { recursive: true, force: true })
  const staging = join(target.stagingRoot, release.tag)
  await mkdir(staging, { recursive: true })
  // The helper's moves must be renames: a copy across volumes can fail half-way.
  if ((await stat(staging)).dev !== (await stat(dirname(target.current))).dev) {
    throw new Error(`The update folder ${staging} is not on the same disk as ${target.current}.`)
  }
  onProgress('downloading', 0)
  const sha256 = await expectedSha256(release, asset.name)
  const file = join(staging, asset.name)
  log(`downloading ${asset.name} (${asset.size} bytes) for ${release.tag}`)
  await downloadVerified({
    asset,
    sha256,
    dest: file,
    onProgress: (percent) => onProgress('downloading', percent)
  })
  onProgress('verifying', 100)
  log(`sha256 matches SHA256SUMS: ${asset.name} ${sha256}`)
  if (target.mode === 'appimage') {
    await chmod(file, 0o755)
    return { tag: release.tag, incoming: file, staging }
  }
  const bundle = await unpackMacZip(file, join(staging, 'unpacked'))
  await rm(file, { force: true })
  log(`unpacked ${bundle}; deleted the zip`)
  return { tag: release.tag, incoming: bundle, staging }
}

export async function writeForkSwapScript(
  input: ForkSwapInput
): Promise<{ script: string; args: string[] }> {
  const script = join(input.staging, `overhedge-swap-${Date.now()}.sh`)
  await writeFile(script, FORK_UPDATE_SWAP_SCRIPT, { mode: 0o700 })
  return { script, args: forkSwapArgs(input) }
}
