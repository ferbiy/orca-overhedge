// Overhedge: the fork's desktop builds (version `<base>+overhedge.<n>.g<sha>`, stamped by the fork's
// mac and Linux workflows) must never replace themselves with an official Orca release. This stops
// the checks, downloads and nudges the same way an unpackaged build does: on macOS (ad-hoc
// signature, Squirrel.Mac could not verify one anyway), in the Linux desktop app (.deb or
// AppImage) and in an Electron-hosted `orca serve`, whose remote updater would otherwise install an
// official AppImage when a paired client asks.
import { app } from 'electron'

export function isOverhedgeDesktopBuild(platform: NodeJS.Platform, version: string): boolean {
  return (platform === 'darwin' || platform === 'linux') && /\+overhedge\./.test(version)
}

/** False for every fork build, serve included; true for every other build. */
export function overhedgeAllowsReleaseUpdates(platform: NodeJS.Platform, version: string): boolean {
  return !isOverhedgeDesktopBuild(platform, version)
}

/** `app.isPackaged`, except false for the fork's desktop builds: the release updater stays off. */
export function releaseUpdatesEnabled(): boolean {
  if (!app.isPackaged) {
    return false
  }
  return overhedgeAllowsReleaseUpdates(process.platform, app.getVersion())
}
