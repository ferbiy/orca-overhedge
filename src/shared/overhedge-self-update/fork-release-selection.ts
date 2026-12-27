// Overhedge: which fork release (GitHub release `v<ver>-overhedge.<n>`) is newer than the running
// build (`<ver>+overhedge.<n>.g<sha10>`), and which of its files this computer installs. Pure, so the
// runtime, the orcad server bundle and the tests share it. See OVERHEDGE.md, "Fork self-update".

export type ForkAppVersion = { base: string; build: number; sha: string | null }

export type ForkReleaseAsset = { name: string; url: string; size: number }

export type ForkRelease = {
  tag: string
  name: string
  body: string
  htmlUrl: string
  publishedAt: string | null
  draft: boolean
  prerelease: boolean
  assets: readonly ForkReleaseAsset[]
}

/** The file a computer installs from a release; `deb` is shown, never installed. */
export type ForkUpdateAssetKind = 'mac-arm64-zip' | 'linux-x64-appimage' | 'linux-amd64-deb'

export type ForkUpdateChoice = {
  release: ForkRelease
  build: number
  base: string
  asset: ForkReleaseAsset | null
  /** Releases newer than the running build, the chosen one included. */
  releasesBehind: number
}

const APP_VERSION_RE = /^(\d+\.\d+\.\d+)\+overhedge\.(\d+)(?:\.g([0-9a-f]{7,40}))?/
const TAG_RE = /^v(\d+\.\d+\.\d+)-overhedge\.(\d+)$/
const ASSET_SHA_RE = /\.g([0-9a-f]{7,40})[-_]/
const ASSET_RES: Record<ForkUpdateAssetKind, RegExp> = {
  'mac-arm64-zip': /-mac-arm64\.zip$/,
  'linux-x64-appimage': /-linux-x86_64\.AppImage$/,
  'linux-amd64-deb': /_amd64\.deb$/
}

export function parseForkAppVersion(version: string): ForkAppVersion | null {
  const match = APP_VERSION_RE.exec(version.trim())
  if (!match) {
    return null
  }
  return { base: match[1], build: Number(match[2]), sha: match[3] ?? null }
}

export function parseForkReleaseTag(tag: string): { base: string; build: number } | null {
  const match = TAG_RE.exec(tag.trim())
  return match ? { base: match[1], build: Number(match[2]) } : null
}

export function forkAssetSha(name: string): string | null {
  return ASSET_SHA_RE.exec(name)?.[1] ?? null
}

export function forkReleaseAsset(
  release: Pick<ForkRelease, 'assets'>,
  kind: ForkUpdateAssetKind | null
): ForkReleaseAsset | null {
  if (!kind) {
    return null
  }
  return release.assets.find((asset) => ASSET_RES[kind].test(asset.name)) ?? null
}

function sameCommit(a: string, b: string): boolean {
  const n = Math.min(a.length, b.length)
  return n >= 7 && a.slice(0, n) === b.slice(0, n)
}

/**
 * The newest published release when it is newer than the running build, else null. The running
 * build's release is found by its commit (the mac zip once carried its own workflow's counter, so
 * `+overhedge.<n>` alone can disagree with the tag); without one, its own build number counts.
 */
export function selectForkUpdate(
  releases: readonly ForkRelease[],
  current: ForkAppVersion,
  kind: ForkUpdateAssetKind | null
): ForkUpdateChoice | null {
  const published = releases
    .filter((release) => !release.draft && !release.prerelease)
    .flatMap((release) => {
      const tag = parseForkReleaseTag(release.tag)
      return tag ? [{ release, ...tag }] : []
    })
    .sort((a, b) => b.build - a.build)
  const newest = published[0]
  if (!newest) {
    return null
  }
  const sha = current.sha
  const own = sha
    ? published.find(({ release }) =>
        release.assets.some((asset) => {
          const assetSha = forkAssetSha(asset.name)
          return assetSha !== null && sameCommit(assetSha, sha)
        })
      )
    : undefined
  const currentBuild = own?.build ?? current.build
  if (newest.build <= currentBuild || own === newest) {
    return null
  }
  return {
    release: newest.release,
    build: newest.build,
    base: newest.base,
    asset: forkReleaseAsset(newest.release, kind),
    releasesBehind: published.filter((entry) => entry.build > currentBuild).length
  }
}

/** `SHA256SUMS` as written by `sha256sum`: `<hex>  <name>` or `<hex> *<name>` per line. */
export function parseSha256Sums(text: string): Map<string, string> {
  const sums = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(line.trim())
    if (match) {
      sums.set(match[2].trim(), match[1].toLowerCase())
    }
  }
  return sums
}

/** The release's list of changes: the notice's own title already says what the first line does. */
export function forkReleaseNotesForNotice(body: string): string {
  const start = Math.max(0, body.search(/^## Overhedge changes\b/m))
  const cut = body.search(/^## Install\b/m)
  return body.slice(start, cut >= start ? cut : undefined).trim()
}
