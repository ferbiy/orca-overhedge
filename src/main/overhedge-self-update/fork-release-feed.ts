// Overhedge: reads the fork's published releases from the public GitHub API (no token). The repo is
// ferbiy/orca-overhedge unless ORCA_OVERHEDGE_RELEASES_REPO names another fork (owner/name).
import * as z from 'zod'
import type { ForkRelease } from '../../shared/overhedge-self-update/fork-release-selection'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

export const OVERHEDGE_RELEASES_REPO = 'ferbiy/orca-overhedge'
const FETCH_TIMEOUT_MS = 20_000

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export function forkReleasesRepo(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.ORCA_OVERHEDGE_RELEASES_REPO?.trim()
  return override && /^[\w.-]+\/[\w.-]+$/.test(override) ? override : OVERHEDGE_RELEASES_REPO
}

const ReleaseShape = lazyZodSchema(() =>
  z.looseObject({
    tag_name: z.string(),
    name: z.string().nullish(),
    body: z.string().nullish(),
    html_url: z.string(),
    published_at: z.string().nullish(),
    draft: z.boolean(),
    prerelease: z.boolean(),
    assets: z.array(
      z.looseObject({ name: z.string(), browser_download_url: z.string(), size: z.number() })
    )
  })
)

/** Unknown entries are skipped, not fatal: one odd release must not hide the others. */
export function parseForkReleases(json: unknown): ForkRelease[] {
  if (!Array.isArray(json)) {
    throw new Error('GitHub answered without a release list')
  }
  return json.flatMap((entry: unknown) => {
    const parsed = ReleaseShape.safeParse(entry)
    if (!parsed.success) {
      return []
    }
    const release = parsed.data
    return [
      {
        tag: release.tag_name,
        name: release.name ?? release.tag_name,
        body: release.body ?? '',
        htmlUrl: release.html_url,
        publishedAt: release.published_at ?? null,
        draft: release.draft,
        prerelease: release.prerelease,
        assets: release.assets.map((asset) => ({
          name: asset.name,
          url: asset.browser_download_url,
          size: asset.size
        }))
      }
    ]
  })
}

export async function fetchForkReleases(
  repo: string = forkReleasesRepo(),
  fetchImpl: FetchLike = fetch
): Promise<ForkRelease[]> {
  const response = await fetchImpl(`https://api.github.com/repos/${repo}/releases?per_page=30`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'orca-overhedge-self-update',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  })
  if (!response.ok) {
    throw new Error(`GitHub releases answered ${response.status}`)
  }
  return parseForkReleases(await response.json())
}
