// Overhedge: one automatic account switch of one Claude chat. It re-pins the chat through the same
// migration `orca account migrate` uses, then: a chat-UI chat stopped by a limit is continued (the
// host replaces its Claude under the new pin and resumes the same session); a terminal pane is
// restarted in place where the host can do that. Every switch leaves a line in the chat, an entry
// in the switch log (desktop notifications read it), and mail to coordinator chats when the
// setting asks. Session timers the restart drops are listed for the chat to make again.
// See OVERHEDGE.md, "Account rules".
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import {
  formatAccountRuleIn,
  formatAccountRuleTime,
  type AccountSwitchEvent,
  type AccountSwitchTriggerKind
} from '../../../shared/claude-accounts/claude-account-rules'
import { NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE } from '../../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'
import { structuredAgentSessionMessageSendMutation } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import {
  formatOrcaSessionAddress,
  isOrcaSessionId
} from '../../../shared/agent-session/identity/orca-session-address'
import {
  usageLimitContinueMessageId,
  usageLimitContinueTag,
  type HostUsageLimitCut
} from '../../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-chain'
import { orcaNotices } from '../../native-chat/agent-session-wire/orca-commands/structured-agent-session-orca-notice'
import { rpcCallerOperationKey } from '../../runtime/rpc/callers/rpc-caller-identity'
import {
  claudeChatDirectory,
  depsFor
} from '../../runtime/rpc/methods/accounts/claude-chat-account-deps'
import { terminalRestartPort } from '../../runtime/rpc/methods/accounts/claude-terminal-restart-port'
import { runClaudeChatMigrationWithRestarts } from '../terminal-restart/claude-terminal-migration'
import {
  claudeAccountLabel,
  pinnedClaudeAccountForChat,
  pinnedClaudeAccountForTerminal
} from '../chat-pins/claude-chat-account-pins'
import { claudeAccountPreparation } from '../chat-pins/claude-chat-account-preparation'
import {
  workersOfCoordinator,
  orchestrationDbOf,
  TERMINAL_PREFIX
} from '../chat-pins/claude-chat-account-orchestration'
import type { AccountRulesHost } from './account-rules-runtime'
import { accountRuleStoreFor } from './account-rule-store'
import {
  findClaudeTranscript,
  liveSessionTimers,
  timerReplayInstruction,
  type SessionTimer
} from './account-switch-timers'

const SWITCH_CALLER = { kind: 'local-cli' } as const
/** How long a terminal switch may wait for its pane to go idle before it is left pinned only. */
const TERMINAL_IDLE_WAIT_SECONDS = 120

export type AccountSwitchRequest = {
  chatId: string
  from: string | null
  to: string
  trigger: AccountSwitchTriggerKind
  /** Plain words: why. */
  reason: string
  /** The limit that stopped a chat-UI chat; continued on the new account. */
  cut?: HostUsageLimitCut
  /** chatAccountSnapshot when the switch was decided; a different one now means someone moved
   *  the chat (or changed the host's account) meanwhile, and this switch is dropped. */
  expected?: string
}

/** What decides a chat's account now: its pin (or its coordinator's) and the host's selection. */
export function chatAccountSnapshot(host: AccountRulesHost, chatId: string): string {
  const router = host.router()
  if (!router) {
    return ''
  }
  const pin = chatId.startsWith(TERMINAL_PREFIX)
    ? pinnedClaudeAccountForTerminal(router, chatId.slice(TERMINAL_PREFIX.length))
    : pinnedClaudeAccountForChat(router, chatId)
  return JSON.stringify([pin?.accountId ?? null, router.selectedProfile()?.accountId ?? null])
}

export function accountRuleLabel(host: AccountRulesHost, accountId: string | null): string {
  if (accountId === null) {
    return 'System default'
  }
  const account = host
    .router()
    ?.savedAccounts()
    .find((entry) => entry.id === accountId)
  return account ? claudeAccountLabel(account) : accountId
}

function homesOf(host: AccountRulesHost): string[] {
  const router = host.router()
  if (!router) {
    return []
  }
  const homes = [
    router.systemDefaultHome(),
    ...router.savedAccounts().map((a) => claudeAccountPreparation(router, a.id).configDir)
  ]
  return homes.filter((home, index) => homes.indexOf(home) === index)
}

async function readTimers(
  host: AccountRulesHost,
  claudeSessionId: string | null,
  since: number
): Promise<SessionTimer[]> {
  if (!claudeSessionId) {
    return []
  }
  const transcript = await findClaudeTranscript(homesOf(host), claudeSessionId).catch(() => null)
  return transcript ? liveSessionTimers(transcript, since, host.now()) : []
}

function timersSentence(replayed: number, lost: number): string {
  if (replayed > 0) {
    return ` Claude was asked to re-create its ${replayed} session timer(s), which the restart dropped.`
  }
  return lost > 0
    ? ` ${lost} session timer(s) were lost (Claude Code keeps them in memory only); re-create them if they are still needed.`
    : ''
}

async function sendToChat(
  host: AccountRulesHost,
  chatId: string,
  text: string,
  cut: HostUsageLimitCut | undefined
): Promise<boolean> {
  const chats = host.host()
  const record = chats?.deps.store.getRecord(chatId)
  if (!chats || !record) {
    return false
  }
  const at = host.now()
  const entropy = randomUUID().replaceAll('-', '').slice(0, 16)
  const mutation = structuredAgentSessionMessageSendMutation({
    sessionId: chatId,
    clientOperationId: cut
      ? usageLimitContinueMessageId(at, usageLimitContinueTag(cut), entropy)
      : `overhedge-account-switch-${entropy}`,
    expectedRuntimeFence: record.lease.runtimeFence,
    body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text }] },
    ...(cut
      ? { usageLimitContinuationOfTurnItemId: cut.turnItemId }
      : { delivery: 'queue-if-active' })
  })
  const sent = await chats.send({ callerKey: rpcCallerOperationKey(SWITCH_CALLER) }, mutation)
  return sent.ok
}

/** Agent mail to the switched chat itself, when it is a coordinator (or the setting says all). */
function mailChat(host: AccountRulesHost, chatId: string, subject: string, body: string): void {
  if (!isOrcaSessionId(chatId)) {
    return
  }
  const runtime = host.runtime()
  try {
    const db: unknown = runtime?.getOrchestrationDb()
    if (
      db &&
      typeof db === 'object' &&
      'insertMessage' in db &&
      typeof db.insertMessage === 'function'
    ) {
      db.insertMessage({
        from: 'orca:account-switch',
        to: formatOrcaSessionAddress(chatId),
        subject,
        body,
        type: 'status'
      })
    }
  } catch (error) {
    host.log(`mail to ${chatId} failed: ${error instanceof Error ? error.message : 'unknown'}`)
  }
}

function isCoordinator(host: AccountRulesHost, chatId: string): boolean {
  try {
    const db = orchestrationDbOf(host.runtime()?.getOrchestrationDb())
    return workersOfCoordinator(db, chatId).some((worker) => worker !== chatId)
  } catch {
    return false
  }
}

export async function runAccountSwitch(
  host: AccountRulesHost,
  request: AccountSwitchRequest
): Promise<AccountSwitchEvent> {
  const { chatId, from, to, trigger, reason, cut } = request
  const id = randomUUID()
  const at = host.now()
  const router = host.router()
  const chats = host.host()
  const runtime = host.runtime()
  const store = router ? accountRuleStoreFor(router) : null
  const state = store ? await store.read() : null
  const record = chats?.deps.store.getRecord(chatId) ?? null
  const fromLabel = accountRuleLabel(host, from)
  const toLabel = accountRuleLabel(host, to)
  const event: AccountSwitchEvent = {
    id,
    at,
    chatId,
    ...(record?.conversationName ? { chatName: record.conversationName } : {}),
    from,
    to,
    trigger,
    reason,
    ok: false
  }
  const finish = async (patch: Partial<AccountSwitchEvent>, restarted: boolean) => {
    Object.assign(event, patch)
    await store
      ?.update((next) => {
        next.events.push(event)
        if (restarted) {
          next.restartedAt[chatId] = at
        }
      })
      .catch((error: unknown) =>
        host.log(`could not record a switch: ${error instanceof Error ? error.message : 'unknown'}`)
      )
    return event
  }
  if (!router || !chats || !runtime) {
    return finish(
      { refusal: 'Claude chats or managed accounts are not available on this host.' },
      false
    )
  }
  const deps = depsFor({ runtime }, chats)
  if (!deps) {
    return finish({ refusal: 'No managed Claude accounts on this host.' }, false)
  }
  const terminal = chatId.startsWith(TERMINAL_PREFIX)
  const pane = terminal
    ? (deps.terminals?.() ?? []).find((entry) => `${TERMINAL_PREFIX}${entry.paneKey}` === chatId)
    : undefined
  const claudeSessionId = terminal
    ? (pane?.claudeSessionId ?? null)
    : (record?.providerHandleChain.at(-1)?.handle.nativeId ?? null)
  const timers = await readTimers(host, claudeSessionId, state?.restartedAt[chatId] ?? 0)
  // No await between this check and the pin write (runClaudeChatMigration runs synchronously
  // first), so a manual move that landed while this switch was being decided always wins.
  if (request.expected !== undefined && chatAccountSnapshot(host, chatId) !== request.expected) {
    return finish(
      {
        refusal: "the chat's account changed while this switch was being decided; nothing changed"
      },
      false
    )
  }
  const result = await runClaudeChatMigrationWithRestarts(
    { ...deps, directory: claudeChatDirectory(chats, { runtime }) },
    {
      to,
      chatIds: [chatId],
      ...(terminal ? { restart: true, timeoutSeconds: TERMINAL_IDLE_WAIT_SECONDS } : {})
    },
    terminal ? terminalRestartPort({ runtime }) : null,
    AbortSignal.timeout((TERMINAL_IDLE_WAIT_SECONDS + 300) * 1000)
  )
  const moved = result.moved.includes(chatId)
  if (!moved) {
    return finish({ refusal: result.lines.join(' ').slice(0, 500) }, false)
  }
  const headline = `Orca moved this chat from ${fromLabel} to ${toLabel} (${reason}).`
  let replayed = 0
  let restarted = false
  if (!terminal) {
    const replay = timers.length > 0 ? `\n\n${timerReplayInstruction(timers, at)}` : ''
    if (cut) {
      restarted = await sendToChat(
        host,
        chatId,
        `${NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE}\n\n(${headline})${replay}`,
        cut
      ).catch(() => false)
    } else if (replay) {
      restarted = await sendToChat(host, chatId, `${headline}${replay}`, undefined).catch(
        () => false
      )
    }
    replayed = restarted ? timers.length : 0
  } else {
    // A terminal restart only happens on a headless host; elsewhere the pin waits for /exit.
    restarted = result.ok
  }
  const lost = restarted || terminal ? timers.length - replayed : 0
  const line = `${headline}${timersSentence(replayed, lost)}${terminal && !result.ok ? ` ${result.lines.at(-1) ?? ''}` : ''}`
  if (!terminal) {
    await orcaNotices(chats)(chatId, `overhedge-account-switch:${id}`, line).catch(() => null)
  }
  const mail = state?.settings.mail ?? 'coordinators'
  if (
    trigger !== 'manual' &&
    (mail === 'all' || (mail === 'coordinators' && isCoordinator(host, chatId)))
  ) {
    mailChat(
      host,
      chatId,
      `Account switched: ${fromLabel} -> ${toLabel}`,
      `From: ${fromLabel}\nTo: ${toLabel}\nReason: ${reason}\nTime: ${formatAccountRuleTime(at)}${timersSentence(replayed, lost)}`
    )
  }
  return finish(
    {
      ok: true,
      ...(replayed ? { timersReplayed: replayed } : {}),
      ...(lost ? { timersLost: lost } : {})
    },
    restarted
  )
}

/** The words for a limit: `5-hour limit on A, resets 16:50 UTC`. */
export function limitReason(
  accountLabel: string,
  window: string | undefined,
  resetsAt: number | undefined,
  now: number
): string {
  const name =
    window === 'session'
      ? '5-hour limit'
      : window?.startsWith('weekly')
        ? 'weekly limit'
        : 'usage limit'
  return `${name} on ${accountLabel}${resetsAt ? `, resets ${formatAccountRuleIn(resetsAt, now)}` : ''}`
}

export const accountRuleUserHome = homedir
