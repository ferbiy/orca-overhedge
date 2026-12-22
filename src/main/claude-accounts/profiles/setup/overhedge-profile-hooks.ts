// Overhedge: keep the hook entries a Claude profile has of its own when the profile's settings are
// synced from the default home. See OVERHEDGE.md, "Claude profile hooks survive a settings sync".
//
// Upstream's sync (claude-profile-settings.ts) applies each top-level key the default home changed
// since the last sync, whole. `hooks` is one key, so any change there (an Orca build rewriting its
// own managed hook commands in ~/.claude/settings.json, as 1.4.291 did) replaced every hook a tool
// had registered in the profile's settings.json. Here `hooks` is merged per entry instead: the
// default home's entries win, and a profile entry stays unless it came from the default home (it
// was there at the last sync) or is one of Orca's managed hooks (Orca installs those itself).
import { createHash } from 'node:crypto'
import { writeFileAtomically } from '../../../filesystem/atomic-file-publication'
import {
  createManagedCommandMatcher,
  hookDefinitionHasManagedCommand
} from '../../../agent-hooks/installation/commands/managed-hook-command-matching'
import type { HookDefinition } from '../../../agent-hooks/installation/configuration/hook-config-schema'
import { isPlainObject } from '../../../agent-hooks/installation/configuration/hooks-json-read'
import { readClaudeProfileObject, type ClaudeProfileRead } from '../claude-profile-paths'

type EntryDigests = Record<string, string[]>

const isOrcaManaged = createManagedCommandMatcher('claude-hook.sh')

/** Beside upstream's record: digests of the default home's hook entries at the last sync. */
export function profileHooksRecordPath(record: string): string {
  return `${record.replace(/\.json$/, '')}-hooks.json`
}

/** Orca's own hook entry, in any form it has written; Orca installs the current one itself. */
function isOrcaManagedEntry(entry: unknown): boolean {
  if (!isPlainObject(entry)) {
    return false
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: settings.json is user-editable JSON, and hookDefinitionHasManagedCommand checks every field it reads (plain object, string commands, a `hooks` array) before use.
  return hookDefinitionHasManagedCommand(entry as HookDefinition, isOrcaManaged)
}

function digest(entry: unknown): string {
  return createHash('sha256').update(JSON.stringify(entry)).digest('hex')
}

function hookTable(settings: unknown): Record<string, unknown[]> {
  if (!isPlainObject(settings) || !isPlainObject(settings.hooks)) {
    return {}
  }
  return Object.fromEntries(
    Object.entries(settings.hooks).filter((pair): pair is [string, unknown[]] =>
      Array.isArray(pair[1])
    )
  )
}

/** The hook entries a tool (not Orca) put in a profile's settings, per event, with their digests.
 *  The account switch gate compares these between two profiles. */
export function nonOrcaHookEntries(
  settings: unknown
): { event: string; digest: string; entry: unknown }[] {
  return Object.entries(hookTable(settings)).flatMap(([event, entries]) =>
    entries
      .filter((entry) => !isOrcaManagedEntry(entry))
      .map((entry) => ({ event, digest: digest(entry), entry }))
  )
}

function entryDigests(settings: unknown): EntryDigests {
  return Object.fromEntries(
    Object.entries(hookTable(settings)).map(([event, entries]) => [event, entries.map(digest)])
  )
}

function readEntryDigests(record: string): EntryDigests | null {
  const read = readClaudeProfileObject(record)
  if (read.kind !== 'present') {
    return null
  }
  return Object.fromEntries(
    Object.entries(read.value).map(([event, digests]) => [
      event,
      Array.isArray(digests) ? digests.filter((each) => typeof each === 'string') : []
    ])
  )
}

/**
 * The merged settings with the profile's own hook entries put back: those neither synced from the
 * default home before nor Orca's managed ones. Unchanged when the merge kept the profile's hooks.
 */
export function keepProfileOwnHooks(
  settings: Record<string, unknown>,
  current: ClaudeProfileRead<Record<string, unknown>>,
  record: string
): Record<string, unknown> {
  if (current.kind !== 'present' || !isPlainObject(current.value.hooks)) {
    return settings
  }
  if (JSON.stringify(settings.hooks) === JSON.stringify(current.value.hooks)) {
    return settings
  }
  const synced = readEntryDigests(profileHooksRecordPath(record))
  const next: Record<string, unknown> = isPlainObject(settings.hooks) ? { ...settings.hooks } : {}
  const merged = hookTable(settings)
  let kept = false
  for (const [event, entries] of Object.entries(hookTable(current.value))) {
    const present = [...(merged[event] ?? [])]
    const presentDigests = new Set(present.map(digest))
    for (const entry of entries) {
      const key = digest(entry)
      if (presentDigests.has(key) || synced?.[event]?.includes(key) || isOrcaManagedEntry(entry)) {
        continue
      }
      present.push(entry)
      presentDigests.add(key)
      kept = true
    }
    if (present.length > 0) {
      next[event] = present
    }
  }
  return kept ? { ...settings, hooks: next } : settings
}

/** Records which hook entries the profile now has from the default home. */
export function recordProfileSyncedHooks(record: string, defaults: Record<string, unknown>): void {
  const path = profileHooksRecordPath(record)
  const digests = entryDigests(defaults)
  if (JSON.stringify(readEntryDigests(path)) !== JSON.stringify(digests)) {
    writeFileAtomically(path, `${JSON.stringify(digests)}\n`, { mode: 0o600 })
  }
}
