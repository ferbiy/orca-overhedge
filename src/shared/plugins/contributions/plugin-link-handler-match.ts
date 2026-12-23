/** Which plugin link handlers open a URL, and the worker command that opens it. Kept free of zod
 *  because the desktop window matches on every link click. */

export const PLUGIN_LINK_HANDLER_LIMIT = 8
export const PLUGIN_LINK_HANDLER_MATCH_LIMIT = 16
export const PLUGIN_LINK_PATTERN_MAX_LENGTH = 512
/** Past this, worker start included, Orca stops waiting for the handler. */
export const PLUGIN_LINK_HANDLER_TIMEOUT_MS = 3_000

const HOST_LABEL_RE = /^[a-z0-9-]+$/

type PluginLinkPattern = { host: string; segments: readonly string[] }

/** What the worker command `linkHandler.<id>` receives. */
export type PluginLinkHandlerArgs = {
  url: string
  /** The id `workspace.list` gives the link's workspace; null when it has none. */
  workspaceId: string | null
}

/** What the panel's `link.opened` event carries. */
export type PluginOpenedLink = PluginLinkHandlerArgs & { handlerId: string }

export function pluginLinkHandlerCommandId(handlerId: string): string {
  return `linkHandler.${handlerId}`
}

/** Only an explicit `opened: true` counts, so a handler that returns nothing falls back. */
export function isPluginLinkOpenedReply(reply: unknown): boolean {
  return typeof reply === 'object' && reply !== null && 'opened' in reply && reply.opened === true
}

export function parsePluginLinkPattern(
  pattern: string
): { ok: true; pattern: PluginLinkPattern } | { ok: false; issue: string } {
  const refuse = (issue: string) => ({ ok: false, issue }) as const
  if (!pattern.startsWith('https://') || !URL.canParse(pattern)) {
    return refuse('must be an https:// URL')
  }
  const url = new URL(pattern)
  if (url.username || url.password || url.port) {
    return refuse('must not have a port or sign-in')
  }
  if (pattern.includes('?') || pattern.includes('#')) {
    return refuse('must not have a query or fragment, which are ignored when matching')
  }
  const labels = url.hostname.split('.')
  if (labels.length < 2 || !labels.every((label) => HOST_LABEL_RE.test(label))) {
    return refuse('must name one exact host, without wildcards')
  }
  // Catches uppercase hosts, dot segments, :443 and unescaped characters, none of which a parsed URL has.
  if (url.href !== pattern) {
    return refuse(`must be written in its normal form, ${url.href}`)
  }
  const segments = url.pathname === '/' ? [] : url.pathname.slice(1).split('/')
  if (segments.includes('')) {
    return refuse('must not have empty path segments or a trailing slash')
  }
  if (segments.some((segment) => segment.includes('*') && segment !== '*')) {
    return refuse('may use * only as a whole path segment')
  }
  return { ok: true, pattern: { host: url.hostname, segments } }
}

/** `url` in the normal form a handler receives, or null when no pattern may ever match it. */
export function matchablePluginLinkUrl(url: string): URL | null {
  if (!URL.canParse(url)) {
    return null
  }
  const parsed = new URL(url)
  return parsed.protocol === 'https:' && !parsed.port && !parsed.username && !parsed.password
    ? parsed
    : null
}

/** A pattern also matches longer paths; the query and fragment are ignored. */
export function pluginLinkPatternsMatch(patterns: readonly string[], url: URL): boolean {
  const path = url.pathname.slice(1).split('/')
  return patterns.some((text) => {
    const parsed = parsePluginLinkPattern(text)
    return (
      parsed.ok &&
      parsed.pattern.host === url.hostname &&
      parsed.pattern.segments.every((segment, index) =>
        segment === '*' ? Boolean(path[index]) : path[index] === segment
      )
    )
  })
}

/** The patterns as a person reads them: "app.example.com/t/*, …". */
export function pluginLinkPatternsText(patterns: readonly string[]): string {
  return patterns.map((pattern) => pattern.replace(/^https:\/\//, '')).join(', ')
}
