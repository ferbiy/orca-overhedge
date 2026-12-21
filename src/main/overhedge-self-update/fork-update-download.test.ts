import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { downloadVerified, expectedSha256 } from './fork-update-download'

const BODY = Buffer.from('the new Orca build')
const SUM = createHash('sha256').update(BODY).digest('hex')
const ASSET = { name: 'Orca-mac-arm64.zip', url: 'https://example.test/zip', size: BODY.length }
const serve = (body: string | Uint8Array) => async () =>
  new Response(typeof body === 'string' ? body : new Uint8Array(body))

let dir: string | null = null
afterEach(() => {
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
  }
  dir = null
})

describe('fork update download', () => {
  it('keeps a file whose sha256 matches', async () => {
    dir = mkdtempSync(join(tmpdir(), 'oh-dl-'))
    const dest = join(dir, ASSET.name)
    await downloadVerified({ asset: ASSET, sha256: SUM, dest, fetchImpl: serve(BODY) })
    const written = readFileSync(dest)
    expect(written.length).toBe(BODY.length)
    expect(written.equals(BODY)).toBe(true)
  })

  it('deletes a file whose sha256 differs', async () => {
    dir = mkdtempSync(join(tmpdir(), 'oh-dl-'))
    const dest = join(dir, ASSET.name)
    const tampered = Buffer.from('the new Orca builD')
    await expect(
      downloadVerified({ asset: ASSET, sha256: SUM, dest, fetchImpl: serve(tampered) })
    ).rejects.toThrow(/does not match/)
    expect(existsSync(dest)).toBe(false)
  })

  it('refuses a file the release sums do not list', async () => {
    const release = {
      tag: 'v1.4.316-overhedge.83',
      assets: [ASSET, { name: 'SHA256SUMS', url: 'https://example.test/sums', size: 1 }]
    }
    await expect(expectedSha256(release, ASSET.name, serve(`${SUM}  other.zip\n`))).rejects.toThrow(
      /does not list/
    )
    await expect(
      expectedSha256(release, ASSET.name, serve(`${SUM}  ${ASSET.name}\n`))
    ).resolves.toBe(SUM)
    await expect(expectedSha256({ ...release, assets: [ASSET] }, ASSET.name)).rejects.toThrow(
      /publishes no SHA256SUMS/
    )
  })
})
