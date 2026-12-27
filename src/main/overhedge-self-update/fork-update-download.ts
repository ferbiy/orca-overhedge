// Overhedge: downloads one release file and checks it against the release's SHA256SUMS (written by
// tools/overhedge/release.sh). A file whose sum differs, or that the sums do not list, is deleted.
import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  parseSha256Sums,
  type ForkRelease,
  type ForkReleaseAsset
} from '../../shared/overhedge-self-update/fork-release-selection'
import type { FetchLike } from './fork-release-feed'

export const SHA256SUMS_ASSET = 'SHA256SUMS'
const SUMS_TIMEOUT_MS = 20_000
const DOWNLOAD_TIMEOUT_MS = 30 * 60_000

export async function expectedSha256(
  release: Pick<ForkRelease, 'assets' | 'tag'>,
  assetName: string,
  fetchImpl: FetchLike = fetch
): Promise<string> {
  const sums = release.assets.find((asset) => asset.name === SHA256SUMS_ASSET)
  if (!sums) {
    throw new Error(`Release ${release.tag} publishes no ${SHA256SUMS_ASSET}`)
  }
  const response = await fetchImpl(sums.url, { signal: AbortSignal.timeout(SUMS_TIMEOUT_MS) })
  if (!response.ok) {
    throw new Error(`${SHA256SUMS_ASSET} answered ${response.status}`)
  }
  const sum = parseSha256Sums(await response.text()).get(assetName)
  if (!sum) {
    throw new Error(`${SHA256SUMS_ASSET} of ${release.tag} does not list ${assetName}`)
  }
  return sum
}

/** Streams `asset` to `dest`, hashing as it goes; throws (and removes `dest`) on any mismatch. */
export async function downloadVerified(input: {
  asset: ForkReleaseAsset
  sha256: string
  dest: string
  onProgress?: (percent: number) => void
  fetchImpl?: FetchLike
}): Promise<void> {
  const { asset, sha256, dest, onProgress } = input
  const response = await (input.fetchImpl ?? fetch)(asset.url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
  })
  if (!response.ok || !response.body) {
    throw new Error(`Download of ${asset.name} answered ${response.status}`)
  }
  const hash = createHash('sha256')
  let received = 0
  let lastPercent = -1
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk)
      received += chunk.length
      const percent = asset.size > 0 ? Math.min(99, Math.floor((received / asset.size) * 100)) : 0
      if (percent !== lastPercent) {
        lastPercent = percent
        onProgress?.(percent)
      }
      callback(null, chunk)
    }
  })
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: fetch's web stream is the type Readable.fromWeb takes.
    await pipeline(Readable.fromWeb(response.body as never), meter, createWriteStream(dest))
    if (asset.size > 0 && received !== asset.size) {
      throw new Error(`${asset.name}: got ${received} bytes, the release lists ${asset.size}`)
    }
    const got = hash.digest('hex')
    if (got !== sha256.toLowerCase()) {
      throw new Error(`${asset.name}: sha256 ${got} does not match ${SHA256SUMS_ASSET} (${sha256})`)
    }
  } catch (error) {
    await rm(dest, { force: true })
    throw error
  }
  onProgress?.(100)
}
