import { describe, expect, it } from 'vitest'
import {
  forkReleaseNotesForNotice,
  parseForkAppVersion,
  parseSha256Sums,
  selectForkUpdate,
  type ForkRelease
} from './fork-release-selection'

function release(
  tag: string,
  sha: string,
  macCounter?: number,
  extra: Partial<ForkRelease> = {}
): ForkRelease {
  const [, base, n] = /^v(.+)-overhedge\.(\d+)$/.exec(tag) ?? []
  const asset = (name: string) => ({ name, url: `https://example.test/${tag}/${name}`, size: 10 })
  return {
    tag,
    name: `Orca ${base} + Overhedge (build ${n})`,
    body: 'Orca **1.0** with the Overhedge patch.\n\n## Overhedge changes\n\n- a fix\n\n## Install\n\n| file | what |',
    htmlUrl: `https://example.test/${tag}`,
    publishedAt: '2026-12-20T00:00:00Z',
    draft: false,
    prerelease: false,
    assets: [
      asset(`Orca-${base}_overhedge.${macCounter ?? n}.g${sha}-mac-arm64.zip`),
      asset(`Orca-${base}_overhedge.${n}.g${sha}-linux-x86_64.AppImage`),
      asset(`orca-ide_${base}+overhedge.${n}.g${sha}_amd64.deb`),
      asset('SHA256SUMS')
    ],
    ...extra
  }
}

const RELEASES = [
  release('v1.4.311-overhedge.78', 'c56e03195b'),
  release('v1.4.316-overhedge.82', 'bc40e1d75f'),
  release('v1.4.316-overhedge.85', 'aaaaaaaaaa', undefined, { draft: true }),
  release('v1.4.316-overhedge.84', 'bbbbbbbbbb', undefined, { prerelease: true }),
  release('v1.4.316-overhedge.83', '0123456789')
]

describe('fork release selection', () => {
  it('parses the running build from the app version', () => {
    expect(parseForkAppVersion('1.4.316+overhedge.82.gbc40e1d75f')).toEqual({
      base: '1.4.316',
      build: 82,
      sha: 'bc40e1d75f'
    })
    expect(parseForkAppVersion('1.4.316')).toBeNull()
  })

  it('offers the newest published release, skipping drafts and prereleases', () => {
    const choice = selectForkUpdate(
      RELEASES,
      { base: '1.4.316', build: 82, sha: 'bc40e1d75f' },
      'mac-arm64-zip'
    )
    expect(choice?.release.tag).toBe('v1.4.316-overhedge.83')
    expect(choice?.asset?.name).toBe('Orca-1.4.316_overhedge.83.g0123456789-mac-arm64.zip')
    expect(choice?.releasesBehind).toBe(1)
  })

  it('finds the running release by commit when the mac counter differs from the tag', () => {
    const releases = [
      release('v1.4.285-overhedge.53', '2fb5cf1c72', 25),
      release('v1.4.285-overhedge.55', '4ea00c0f7c')
    ]
    // A mac build stamped 25 is release 53: 55 is newer, and 53 itself is not offered again.
    expect(
      selectForkUpdate(releases, { base: '1.4.285', build: 25, sha: '2fb5cf1c72' }, 'mac-arm64-zip')
        ?.release.tag
    ).toBe('v1.4.285-overhedge.55')
    expect(
      selectForkUpdate(
        releases.slice(0, 1),
        { base: '1.4.285', build: 25, sha: '2fb5cf1c72' },
        'mac-arm64-zip'
      )
    ).toBeNull()
  })

  it('offers nothing to the newest build or a newer local one', () => {
    const current = { base: '1.4.316', build: 83, sha: '0123456789' }
    expect(selectForkUpdate(RELEASES, current, 'linux-x64-appimage')).toBeNull()
    expect(selectForkUpdate(RELEASES, { base: '1.4.316', build: 90, sha: null }, null)).toBeNull()
  })

  it('reads SHA256SUMS in both sha256sum formats', () => {
    const a = 'a'.repeat(64)
    const b = 'B'.repeat(64)
    const sums = parseSha256Sums(`${a}  Orca.zip\n${b} *orca.deb\nnot a line\n`)
    expect(sums.get('Orca.zip')).toBe(a)
    expect(sums.get('orca.deb')).toBe('b'.repeat(64))
    expect(sums.size).toBe(2)
  })

  it('drops the install section from the notes', () => {
    expect(forkReleaseNotesForNotice(RELEASES[0].body)).toBe('## Overhedge changes\n\n- a fix')
  })
})
