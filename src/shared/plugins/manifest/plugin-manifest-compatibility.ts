import type { PluginCatalogRelease } from '../catalog/plugin-catalog-release'
import {
  PLUGIN_CONTRIBUTION_POINTS,
  PLUGIN_RESERVED_CONTRIBUTION_POINTS
} from '../contributions/plugin-contribution-points'
import { isPluginJsonObject } from './plugin-json-object'
import { satisfiesOrcaEngineRange } from './plugin-manifest'

/** Newest manifest format this build reads. */
export const PLUGIN_MANIFEST_VERSION_CURRENT = 2

/** Lenient pre-read of a manifest the strict schema rejected. A plugin built for a newer Orca
 *  fails on fields this build has never heard of; naming the version gap is the useful fix. */
export function pluginManifestCompatibilityError(raw: unknown, hostVersion: string): string | null {
  if (typeof raw !== 'object' || raw === null) {
    return null
  }
  const engines = 'engines' in raw ? raw.engines : undefined
  const range =
    typeof engines === 'object' && engines !== null && 'orca' in engines ? engines.orca : undefined
  // Why only the leading floor: a later range grammar (`>=1.6.0 <2`) must still name the gap here.
  const floor = typeof range === 'string' ? /^\s*(>=\d+\.\d+\.\d+)/.exec(range)?.[1] : undefined
  if (typeof range === 'string' && floor && !satisfiesOrcaEngineRange(hostVersion, floor)) {
    return `requires Orca ${range} (this is ${hostVersion})`
  }
  const version = 'manifestVersion' in raw ? raw.manifestVersion : undefined
  if (
    typeof version === 'number' &&
    Number.isInteger(version) &&
    version > PLUGIN_MANIFEST_VERSION_CURRENT
  ) {
    return `requires Orca support for manifest format ${version} (this is ${hostVersion})`
  }
  const unsupported = unsupportedContributionPoints(raw)
  return unsupported.length > 0
    ? `uses ${unsupported.join(', ')}, which this Orca (${hostVersion}) does not support: update Orca, or check the spelling`
    : null
}

const KNOWN_CONTRIBUTION_POINTS: ReadonlySet<string> = new Set([
  ...PLUGIN_CONTRIBUTION_POINTS,
  ...Object.keys(PLUGIN_RESERVED_CONTRIBUTION_POINTS),
  // Format 1 accepted it and Orca never read it.
  'agents'
])
const CONTRIBUTION_POINT_RE = /^[A-Za-z][A-Za-z0-9]{0,39}$/

/** `contributes` keys are the features a plugin needs, so an unknown one names the version gap that
 *  engines.orca missed. Odd names are left to the schema error, which quotes them. */
function unsupportedContributionPoints(raw: object): string[] {
  const contributes = 'contributes' in raw ? raw.contributes : undefined
  return isPluginJsonObject(contributes)
    ? Object.keys(contributes)
        .filter((key) => !KNOWN_CONTRIBUTION_POINTS.has(key) && CONTRIBUTION_POINT_RE.test(key))
        .slice(0, 5)
        .map((key) => `contributes.${key}`)
    : []
}

/** Why before any download: a release for a newer Orca stays listed, but fetching bytes this
 *  build will refuse only delays the real answer. */
export function pluginCatalogReleaseCompatibilityError(
  release: PluginCatalogRelease,
  hostVersion: string
): string | null {
  return satisfiesOrcaEngineRange(hostVersion, `>=${release.minimumOrca}`)
    ? null
    : `requires Orca >=${release.minimumOrca} (this is ${hostVersion})`
}
