import { expect, it } from 'vitest'
import { pluginHostVersion } from '../installation/plugin-host-version'
import { pluginManifestCompatibilityError } from './plugin-manifest-compatibility'
import { satisfiesOrcaEngineRange } from './plugin-manifest-engine-range'

const needs = (orca: string, contributes: Record<string, unknown>) => ({
  manifestVersion: 2,
  engines: { orca },
  contributes
})

it('tells a host without link handlers to update, and lets this build run them', () => {
  const manifest = needs('>=1.4.322', { linkHandlers: [] })
  for (const shipped of ['1.4.319', '1.4.319+overhedge.66.gabcdef0', '1.4.321']) {
    expect(pluginManifestCompatibilityError(manifest, shipped)).toBe(
      `requires Orca >=1.4.322 (this is ${shipped})`
    )
  }
  expect(satisfiesOrcaEngineRange(pluginHostVersion('1.4.319'), '>=1.4.322')).toBe(true)
})

it('names a contribution point this build lacks when engines.orca did not', () => {
  expect(
    pluginManifestCompatibilityError(needs('>=1.4.0', { panels: [], timeMachines: [] }), '1.4.322')
  ).toBe(
    'uses contributes.timeMachines, which this Orca (1.4.322) does not support: update Orca, or check the spelling'
  )
  expect(pluginManifestCompatibilityError(needs('>=1.4.0', { panels: 1 }), '1.4.322')).toBeNull()
})
