// Overhedge: may a chat move from one Claude account to another? Two checks, for manual moves,
// /orca-account and automatic switches alike:
// 1. the target account's own hooks (settings.json `hooks`, Orca's own left out) include every
//    hook the current account has, and the scripts they name exist. A host without such hooks
//    always passes;
// 2. when the allow-list setting names accounts, the target is one of them.
// A refusal names what is missing. See OVERHEDGE.md, "Account rules".
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDefinitiveAbsence } from '../../../shared/errors/definitive-filesystem-absence'
import { nonOrcaHookEntries } from '../profiles/setup/overhedge-profile-hooks'
import { claudeAccountPreparation } from '../chat-pins/claude-chat-account-preparation'
import type { ClaudeChatAccountDeps } from '../chat-pins/claude-chat-account-current'

export type AccountSwitchGateResult = { ok: true } | { ok: false; reason: string }

type GateRouter = ClaudeChatAccountDeps['router']

type SettingsRead =
  | { kind: 'present'; value: unknown }
  | { kind: 'absent' }
  | { kind: 'unreadable' }

async function readSettings(home: string): Promise<SettingsRead> {
  let text: string
  try {
    text = await readFile(join(home, 'settings.json'), 'utf8')
  } catch (error) {
    return isDefinitiveAbsence(error) ? { kind: 'absent' } : { kind: 'unreadable' }
  }
  try {
    return { kind: 'present', value: JSON.parse(text.replace(/^\uFEFF/, '')) }
  } catch {
    return { kind: 'unreadable' }
  }
}

function homeOf(router: GateRouter, accountId: string | null): string {
  return accountId === null
    ? router.systemDefaultHome()
    : claudeAccountPreparation(router, accountId).configDir
}

/** The commands of one hook entry, for the refusal text. */
function commandsOf(entry: unknown): string[] {
  const hooks =
    entry !== null && typeof entry === 'object' && 'hooks' in entry && Array.isArray(entry.hooks)
      ? entry.hooks
      : []
  return hooks.flatMap((hook: unknown) =>
    hook !== null &&
    typeof hook === 'object' &&
    'command' in hook &&
    typeof hook.command === 'string'
      ? [hook.command]
      : []
  )
}

const SCRIPT_PATH =
  /(?:^|[\s"'=])((?:\/|~\/)[^\s"';|&]+\.(?:py|sh|js|mjs|cjs|ts|rb|pl))(?=$|[\s"';|&])/g

/** Absolute script paths a command runs (`python3 /x/hook.py`); `~/` is the user's home. */
export function scriptPathsOf(command: string, userHome: string): string[] {
  return [...command.matchAll(SCRIPT_PATH)].map((match) =>
    match[1].startsWith('~/') ? join(userHome, match[1].slice(2)) : match[1]
  )
}

/** A hook guarded by `test -f <script> && ...` runs only when its script is there; not required. */
function isGuarded(command: string, path: string): boolean {
  return command.includes(`-f ${path}`) || command.includes(`-e ${path}`)
}

function clip(text: string, max = 160): string {
  return text.length > max ? `${text.slice(0, max - 3)}...` : text
}

export async function checkAccountSwitch(input: {
  router: GateRouter
  from: string | null
  to: string
  allowedAccounts: readonly string[]
  labelOf: (accountId: string | null) => string
  userHome: string
}): Promise<AccountSwitchGateResult> {
  const { router, from, to, labelOf } = input
  if (input.allowedAccounts.length > 0 && !input.allowedAccounts.includes(to)) {
    return {
      ok: false,
      reason: `${labelOf(to)} is not in this host's allowed accounts (${input.allowedAccounts.map((id) => labelOf(id)).join(', ')}); change them with orca account rule settings --allowed.`
    }
  }
  if (from === to) {
    return { ok: true }
  }
  const [current, target] = await Promise.all([
    readSettings(homeOf(router, from)),
    readSettings(homeOf(router, to))
  ])
  const needed = current.kind === 'present' ? nonOrcaHookEntries(current.value) : []
  if (needed.length === 0) {
    return { ok: true }
  }
  if (target.kind === 'unreadable') {
    return {
      ok: false,
      reason: `Orca cannot read the hooks of ${labelOf(to)} (its settings.json), so it cannot tell whether that account keeps the hooks of ${labelOf(from)}.`
    }
  }
  const have = new Set(
    (target.kind === 'present' ? nonOrcaHookEntries(target.value) : []).map(
      (entry) => `${entry.event}\u0000${entry.digest}`
    )
  )
  const missing: string[] = []
  for (const entry of needed) {
    if (!have.has(`${entry.event}\u0000${entry.digest}`)) {
      missing.push(`${entry.event}: ${clip(commandsOf(entry.entry).join(' ; ') || 'a hook entry')}`)
      continue
    }
    for (const command of commandsOf(entry.entry)) {
      for (const path of scriptPathsOf(command, input.userHome)) {
        if (
          !isGuarded(command, path) &&
          !(await access(path).then(
            () => true,
            () => false
          ))
        ) {
          missing.push(`${entry.event}: script ${path} is missing`)
        }
      }
    }
  }
  if (missing.length === 0) {
    return { ok: true }
  }
  const shown = missing.slice(0, 6)
  return {
    ok: false,
    reason: `${labelOf(to)} lacks hooks that ${labelOf(from)} has: ${shown.join('; ')}${missing.length > shown.length ? `; and ${missing.length - shown.length} more` : ''}.`
  }
}
