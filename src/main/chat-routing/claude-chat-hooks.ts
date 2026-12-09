// Overhedge: the hooks Claude Code runs for a chat (what its terminal `/hooks` lists), from the
// settings files it reads (managed, the account's, the project's shared and local ones) and the
// enabled plugins' hooks/hooks.json. Read-only: it reads and parses those files, never writes one.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  OverhedgeClaudeHook,
  OverhedgeClaudeHooks,
  OverhedgeClaudeHooksScope,
  OverhedgeClaudeHooksSource
} from '../../shared/rpc-contract/overhedge-claude-hooks-params'

const MAX_FILE_BYTES = 1024 * 1024
const MAX_HOOKS = 500
const MAX_DETAIL = 2000
const MAX_PLUGINS = 100

/** Reads a file's text; null when it does not exist. */
export type ClaudeHooksRead = (path: string) => Promise<string | null>

export const nodeClaudeHooksRead: ClaudeHooksRead = async (path) => {
  try {
    const text = await readFile(path, 'utf8')
    return text.length > MAX_FILE_BYTES ? text.slice(0, MAX_FILE_BYTES) : text
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error.code === 'ENOENT' || error.code === 'ENOTDIR')
    ) {
      return null
    }
    throw error
  }
}

export function managedClaudeSettingsPath(platform: NodeJS.Platform): string {
  if (platform === 'darwin') {
    return '/Library/Application Support/ClaudeCode/managed-settings.json'
  }
  return platform === 'win32'
    ? 'C:\\Program Files\\ClaudeCode\\managed-settings.json'
    : '/etc/claude-code/managed-settings.json'
}

type SourceSpec = { scope: OverhedgeClaudeHooksScope; path: string; plugin?: string }

export function claudeHooksSources(input: {
  cwd?: string
  configDir?: string
  plugins?: readonly { name: string; path: string }[]
  platform: NodeJS.Platform
}): SourceSpec[] {
  const sources: SourceSpec[] = [
    { scope: 'managed', path: managedClaudeSettingsPath(input.platform) }
  ]
  if (input.configDir) {
    sources.push({ scope: 'user', path: join(input.configDir, 'settings.json') })
  }
  if (input.cwd) {
    sources.push(
      { scope: 'project', path: join(input.cwd, '.claude', 'settings.json') },
      { scope: 'local', path: join(input.cwd, '.claude', 'settings.local.json') }
    )
  }
  for (const plugin of (input.plugins ?? []).slice(0, MAX_PLUGINS)) {
    sources.push({
      scope: 'plugin',
      path: join(plugin.path, 'hooks', 'hooks.json'),
      plugin: plugin.name
    })
  }
  return sources
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, MAX_DETAIL) : undefined
}

/** The hooks a parsed settings or hooks.json file defines, in file order. */
export function claudeHooksIn(parsed: unknown, source: SourceSpec): OverhedgeClaudeHook[] {
  const table = isRecord(parsed) && isRecord(parsed.hooks) ? parsed.hooks : undefined
  if (!table) {
    return []
  }
  const hooks: OverhedgeClaudeHook[] = []
  for (const [event, groups] of Object.entries(table)) {
    for (const group of Array.isArray(groups) ? groups : []) {
      if (!isRecord(group)) {
        continue
      }
      const matcher = text(group.matcher)
      for (const hook of Array.isArray(group.hooks) ? group.hooks : []) {
        if (!isRecord(hook)) {
          continue
        }
        const detail = text(hook.command) ?? text(hook.prompt) ?? text(hook.url)
        hooks.push({
          event,
          ...(matcher ? { matcher } : {}),
          type: text(hook.type) ?? 'command',
          ...(detail ? { detail } : {}),
          ...(typeof hook.timeout === 'number' ? { timeout: hook.timeout } : {}),
          scope: source.scope,
          path: source.path,
          ...(source.plugin ? { plugin: source.plugin } : {})
        })
      }
    }
  }
  return hooks
}

export async function readClaudeHooksFiles(
  input: {
    sessionId: string
    cwd?: string
    configDir?: string
    plugins?: readonly { name: string; path: string }[]
    platform: NodeJS.Platform
  },
  read: ClaudeHooksRead = nodeClaudeHooksRead
): Promise<OverhedgeClaudeHooks> {
  const specs = claudeHooksSources(input)
  const results = await Promise.all(
    specs.map(async (spec) => {
      try {
        const content = await read(spec.path)
        if (content === null) {
          return { spec, exists: false, hooks: [], disablesAll: false }
        }
        const parsed: unknown = JSON.parse(content)
        return {
          spec,
          exists: true,
          hooks: claudeHooksIn(parsed, spec),
          disablesAll: isRecord(parsed) && parsed.disableAllHooks === true
        }
      } catch (error) {
        return {
          spec,
          exists: true,
          hooks: [],
          disablesAll: false,
          error: error instanceof Error ? error.message.slice(0, 300) : String(error)
        }
      }
    })
  )
  // Plugins with no hooks file are left out; settings files are always listed.
  const sources: OverhedgeClaudeHooksSource[] = results
    .filter((result) => result.exists || result.spec.scope !== 'plugin')
    .map((result) => ({
      scope: result.spec.scope,
      path: result.spec.path,
      exists: result.exists,
      ...(result.spec.plugin ? { plugin: result.spec.plugin } : {}),
      count: result.hooks.length,
      ...('error' in result && result.error ? { error: result.error } : {}),
      ...(result.disablesAll ? { disablesAll: true } : {})
    }))
  const all = results.flatMap((result) => result.hooks)
  return {
    sessionId: input.sessionId,
    sources,
    hooks: all.slice(0, MAX_HOOKS),
    ...(results.some((result) => result.disablesAll) ? { allDisabled: true } : {}),
    ...(all.length > MAX_HOOKS ? { more: all.length - MAX_HOOKS } : {})
  }
}

/** The row a `/hooks` gets where no panel opens (the phone, an older desktop). */
export function claudeHooksLine(hooks: OverhedgeClaudeHooks): string {
  if (hooks.hooks.length === 0) {
    return 'Claude runs no hooks in this chat. On the desktop, /hooks shows the settings files it reads.'
  }
  const byEvent = new Map<string, number>()
  for (const hook of hooks.hooks) {
    byEvent.set(hook.event, (byEvent.get(hook.event) ?? 0) + 1)
  }
  const events = [...byEvent].map(([event, count]) => `${event} ${count}`).join(', ')
  const files = hooks.sources
    .filter((source) => source.count > 0)
    .map((source) => source.path)
    .join(', ')
  const off = hooks.allDisabled ? ' All hooks are turned off (disableAllHooks).' : ''
  return `Hooks Claude runs here: ${hooks.hooks.length + (hooks.more ?? 0)} (${events}), from ${files}.${off} On the desktop, /hooks lists each one.`
}
