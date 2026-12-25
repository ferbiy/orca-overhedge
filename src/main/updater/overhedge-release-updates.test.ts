import { describe, expect, it } from 'vitest'
import { isOverhedgeDesktopBuild, overhedgeAllowsReleaseUpdates } from './overhedge-release-updates'

const FORK = '1.4.273+overhedge.21.g0123456789'

describe('isOverhedgeDesktopBuild', () => {
  it('matches the fork version stamp on macOS and Linux', () => {
    expect(isOverhedgeDesktopBuild('darwin', FORK)).toBe(true)
    expect(isOverhedgeDesktopBuild('linux', FORK)).toBe(true)
    expect(isOverhedgeDesktopBuild('win32', FORK)).toBe(false)
    expect(isOverhedgeDesktopBuild('darwin', '1.4.273')).toBe(false)
    expect(isOverhedgeDesktopBuild('linux', '1.4.273')).toBe(false)
    expect(isOverhedgeDesktopBuild('darwin', '1.4.273-local.1.abc')).toBe(false)
  })
})

describe('overhedgeAllowsReleaseUpdates', () => {
  it('turns release updates off for the fork desktop app on macOS and Linux', () => {
    expect(overhedgeAllowsReleaseUpdates('darwin', FORK)).toBe(false)
    expect(overhedgeAllowsReleaseUpdates('linux', FORK)).toBe(false)
  })

  it('leaves official builds alone', () => {
    expect(overhedgeAllowsReleaseUpdates('linux', '1.4.273')).toBe(true)
    expect(overhedgeAllowsReleaseUpdates('darwin', '1.4.273')).toBe(true)
  })
})
