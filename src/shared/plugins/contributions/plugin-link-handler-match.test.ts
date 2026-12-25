import { describe, expect, it } from 'vitest'
import {
  isPluginLinkOpenedReply,
  matchablePluginLinkUrl,
  parsePluginLinkPattern,
  pluginLinkPatternsMatch
} from './plugin-link-handler-match'

const PATTERNS = ['https://app.clickup.com/t/*', 'https://app.clickup.com/*/t/*']

function opens(url: string, patterns: readonly string[] = PATTERNS): boolean {
  const parsed = matchablePluginLinkUrl(url)
  return parsed !== null && pluginLinkPatternsMatch(patterns, parsed)
}

describe('plugin link patterns', () => {
  it.each([
    'https://app.clickup.com/t/86abc',
    'https://app.clickup.com/t/9001/DEV-12',
    'https://app.clickup.com/9001/t/86abc?comment=1#top',
    'HTTPS://APP.CLICKUP.COM:443/t/86abc'
  ])('opens %s', (url) => {
    expect(opens(url)).toBe(true)
  })

  it.each([
    'https://app.clickup.com/t',
    'https://app.clickup.com/t/',
    'https://app.clickup.com/9001/v/li/42',
    'https://app.clickup.com/tasks/86abc',
    'http://app.clickup.com/t/86abc',
    'https://app.clickup.com:8443/t/86abc',
    'https://user@app.clickup.com/t/86abc',
    'https://app.clickup.com@evil.example/t/86abc',
    'https://app.clickup.com.evil.example/t/86abc',
    'https://xapp.clickup.com/t/86abc',
    'https://evil.example/https://app.clickup.com/t/86abc',
    'https://app.clickup.com/t/../login',
    'not a url'
  ])('leaves %s to the browser', (url) => {
    expect(opens(url)).toBe(false)
  })

  it('reads pattern text literally, never as a regular expression', () => {
    expect(opens('https://example.com/aXb', ['https://example.com/a.b'])).toBe(false)
    expect(opens('https://example.com/a.b', ['https://example.com/a.b'])).toBe(true)
  })

  it.each([
    'http://example.com/t/*',
    'https://*.example.com/t/*',
    'https://*/t/*',
    'https://example.com:8443/t/*',
    'https://user@example.com/t/*',
    'https://Example.com/t/*',
    'https://localhost/t/*',
    'https://example.com/t/*?view=1',
    'https://example.com/t/*#top',
    'https://example.com/t/',
    'https://example.com//t',
    'https://example.com/a/../t',
    'https://example.com/task-*',
    'https://example.com/**',
    'example.com/t/*'
  ])('refuses the pattern %s', (pattern) => {
    expect(parsePluginLinkPattern(pattern).ok).toBe(false)
  })
})

it('counts only an explicit opened: true as opened', () => {
  expect(isPluginLinkOpenedReply({ opened: true })).toBe(true)
  for (const reply of [undefined, null, true, {}, { opened: 'true' }, { opened: false }]) {
    expect(isPluginLinkOpenedReply(reply)).toBe(false)
  }
})
