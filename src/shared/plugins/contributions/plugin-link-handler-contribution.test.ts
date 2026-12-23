import { describe, expect, it } from 'vitest'
import { fingerprintPluginConsent } from '../approval/plugin-consent-fingerprint'
import { parsePluginManifest } from '../manifest/plugin-manifest'

const HANDLER = {
  id: 'task',
  title: 'Acme Tasks',
  match: ['https://tasks.example.com/t/*'],
  panel: 'tasks',
  defaultSetting: 'openLinks'
}

function manifestWith(linkHandlers: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    manifestVersion: 2,
    execution: 'trusted-worker',
    id: 'tasks',
    publisher: 'acme',
    name: 'Acme Tasks',
    version: '1.0.0',
    engines: { orca: '>=1.4.322' },
    pluginApi: 1,
    main: 'worker.mjs',
    capabilities: [{ kind: 'settings:own' }],
    contributes: {
      panels: [{ id: 'tasks', title: 'Tasks', entry: 'panel.html' }],
      settings: [
        { key: 'openLinks', type: 'boolean', title: 'Open links here', default: true },
        { key: 'team', type: 'string', title: 'Team' }
      ],
      linkHandlers
    },
    ...overrides
  }
}

function refusal(manifest: unknown): string {
  const parsed = parsePluginManifest(manifest)
  return parsed.ok ? 'accepted' : parsed.error
}

function fingerprint(linkHandlers: unknown[]): string {
  const parsed = parsePluginManifest(manifestWith(linkHandlers))
  if (!parsed.ok) {
    throw new Error(parsed.error)
  }
  return fingerprintPluginConsent(parsed.manifest, 'same-content')
}

describe('contributes.linkHandlers', () => {
  it('accepts a handler with a panel and a boolean default setting', () => {
    expect(parsePluginManifest(manifestWith([HANDLER]))).toMatchObject({
      ok: true,
      manifest: { contributes: { linkHandlers: [HANDLER] } }
    })
  })

  it.each([
    ['a wildcard host', { ...HANDLER, match: ['https://*.example.com/t/*'] }, /one exact host/],
    ['no patterns', { ...HANDLER, match: [] }, /match/],
    [
      'more than 16 patterns',
      {
        ...HANDLER,
        match: Array.from({ length: 17 }, (_, index) => `https://tasks.example.com/${index}`)
      },
      /match/
    ],
    ['an unknown panel', { ...HANDLER, panel: 'gone' }, /unknown contributed panel: gone/],
    ['an unknown setting', { ...HANDLER, defaultSetting: 'gone' }, /boolean.*gone/],
    ['a setting that is not a boolean', { ...HANDLER, defaultSetting: 'team' }, /boolean.*team/]
  ])('refuses %s', (_name, handler, error) => {
    expect(refusal(manifestWith([handler]))).toMatch(error)
  })

  it('refuses two handlers with one id', () => {
    expect(refusal(manifestWith([HANDLER, HANDLER]))).toMatch(/duplicate linkHandlers id: task/)
  })

  it('needs a worker, the trusted-worker profile and a release that reads it', () => {
    expect(refusal(manifestWith([HANDLER], { main: undefined }))).toMatch(/linkHandlers/)
    expect(refusal(manifestWith([HANDLER], { execution: 'sandboxed-ui' }))).not.toBe('accepted')
    expect(refusal(manifestWith([HANDLER], { engines: { orca: '>=1.4.321' } }))).toMatch(
      /linkHandlers.*1\.4\.322/
    )
  })

  it('asks for approval again when a plugin opens more links or starts taking the click', () => {
    const { defaultSetting: _defaultSetting, ...menuOnly } = HANDLER
    const approved = fingerprint([menuOnly])
    expect(fingerprint([{ ...menuOnly, title: 'Renamed' }])).toBe(approved)
    expect(
      fingerprint([{ ...menuOnly, match: [...HANDLER.match, 'https://docs.example.com/*'] }])
    ).not.toBe(approved)
    expect(fingerprint([HANDLER])).not.toBe(approved)
  })
})
