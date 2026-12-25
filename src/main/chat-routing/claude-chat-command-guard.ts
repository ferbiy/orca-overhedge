// Overhedge: Claude chat commands Orca answers on the server before they reach Claude, on the same
// seam as `/rc` and `/orca-account` (structured-agent-session-send-compatibility.ts), so desktop
// and phone behave the same and released clients need nothing new:
// - Claude Code's terminal-only built-ins (see claude-chat-commands.ts) get an Orca row that says
//   where the same thing lives in Orca, unless the session's own catalog now offers the name;
// - `/config key=value` and `/autocompact <value>`, which save to the account's global
//   settings.json, need the same command sent again within 2 minutes;
// - `/rename [name]` renames the Orca chat (bare: Orca names it from the conversation);
// - `/fast [on|off]` sets the chat's fast-mode option.
import type { ClaudeHelpCatalogRow } from '../../shared/chat-routing/claude-chat-help'
import { refuseUnclassified } from '../../shared/agent-session/failures/agent-session-wire-refusals'
import type {
  AgentSessionMutationResult,
  AgentSessionSendResult
} from '../../shared/agent-session/agent-session-wire'
import type { AgentJournalCursor } from '../../shared/agent-session/journal/agent-session-journal-identity'
import {
  SETTINGS_CONFIRM_WINDOW_MS,
  claudeSettingsGuardNotice,
  claudeTuiOnlyCommandToIntercept,
  claudeTuiOnlyNotice,
  parseChatSlashCommand,
  settingsCommandKey,
  writesClaudeUserSettings
} from '../../shared/chat-routing/claude-chat-commands'
import {
  acceptedOrcaCommandReply,
  orcaCommandReplies,
  type OrcaCommandReplyLedger
} from '../native-chat/agent-session-wire/orca-commands/structured-agent-session-orca-notice'
import { errorMessage } from '../../shared/errors/error-message'

const MAX_NAME_LENGTH = 4096
const ROW_PREFIX = 'overhedge-chat-command:'

type Notice = { fence: number; cursor: AgentJournalCursor }
type Reply = AgentSessionMutationResult<AgentSessionSendResult>

export type ClaudeChatCommandHost = {
  provider: (sessionId: string) => string | undefined
  /** The session's own command catalog (live, else at rest); undefined when unknown. */
  catalog: (sessionId: string) => readonly ClaudeHelpCatalogRow[] | undefined
  appendOrcaNotice: (
    sessionId: string,
    noticeId: string,
    text: string,
    tone?: string
  ) => Promise<Notice | null>
  rename: (sessionId: string, name: string) => Promise<boolean>
  regenerateName: (sessionId: string) => boolean
  /** The text row for a command Orca has a desktop panel for (`/status`), where no panel opens:
   *  the phone, or an older desktop. Undefined keeps the pointer row. */
  panelText?: (sessionId: string, name: string, argument: string) => Promise<string | undefined>
  fastMode: (sessionId: string) => boolean
  setFastMode: (
    sessionId: string,
    clientOperationId: string,
    on: boolean
  ) => Promise<{ ok: true } | { ok: false; reason: string }>
  now: () => number
}

type SendLike = {
  envelope: { sessionId: string; clientOperationId: string }
  body: { blocks: readonly unknown[] }
}

function soleText(params: SendLike): string | null {
  const [block, ...rest] = params.body.blocks
  if (rest.length > 0 || block === null || typeof block !== 'object') {
    return null
  }
  const type: unknown = 'type' in block ? block.type : undefined
  const text: unknown = 'text' in block ? block.text : undefined
  return type === 'text' && typeof text === 'string' ? text : null
}

/** Settings commands waiting for their confirming repeat, by chat. In memory: a restart only
 *  means the user is asked once more. */
export class SettingsConfirmations {
  private readonly pending = new Map<string, { key: string; at: number }>()
  /** Sends already let through, so a client's retry of one passes again instead of asking. */
  private readonly passed = new Set<string>()

  constructor(private readonly capacity = 256) {}

  /** True when this is the confirming repeat (and consumes it); otherwise records the ask. */
  confirm(sessionId: string, clientOperationId: string, key: string, now: number): boolean {
    const operation = `${sessionId}\u0000${clientOperationId}`
    if (this.passed.has(operation)) {
      return true
    }
    const earlier = this.pending.get(sessionId)
    if (earlier && earlier.key === key && now - earlier.at <= SETTINGS_CONFIRM_WINDOW_MS) {
      this.pending.delete(sessionId)
      this.passed.add(operation)
      while (this.passed.size > this.capacity) {
        const oldest = this.passed.values().next().value
        if (oldest === undefined) {
          break
        }
        this.passed.delete(oldest)
      }
      return true
    }
    this.pending.set(sessionId, { key, at: now })
    return false
  }
}

const settingsConfirmations = new SettingsConfirmations()

type Plan =
  | { kind: 'pass' }
  | { kind: 'answer'; run: () => Promise<{ text: string; tone?: string }> }

function plan(
  host: ClaudeChatCommandHost,
  params: SendLike,
  text: string,
  confirmations: SettingsConfirmations
): Plan | null {
  const command = parseChatSlashCommand(text)
  if (!command) {
    return null
  }
  const { sessionId, clientOperationId } = params.envelope
  if (writesClaudeUserSettings(command)) {
    if (
      confirmations.confirm(sessionId, clientOperationId, settingsCommandKey(command), host.now())
    ) {
      return { kind: 'pass' }
    }
    return {
      kind: 'answer',
      run: async () => ({ text: claudeSettingsGuardNotice(text), tone: 'warning' })
    }
  }
  if (command.name === 'rename' && !/[\r\n]/u.test(command.argument)) {
    return { kind: 'answer', run: () => renameChat(host, sessionId, command.argument) }
  }
  if (command.name === 'fast') {
    return {
      kind: 'answer',
      run: () => setFast(host, sessionId, clientOperationId, command.argument)
    }
  }
  const entry = claudeTuiOnlyCommandToIntercept(command.name, host.catalog(sessionId))
  return entry
    ? {
        kind: 'answer',
        run: async () => ({
          text:
            (entry.panel
              ? await host
                  .panelText?.(sessionId, entry.name, command.argument)
                  .catch(() => undefined)
              : undefined) ?? claudeTuiOnlyNotice(command.name, entry)
        })
      }
    : null
}

async function renameChat(
  host: ClaudeChatCommandHost,
  sessionId: string,
  argument: string
): Promise<{ text: string; tone?: string }> {
  if (argument === '') {
    return host.regenerateName(sessionId)
      ? { text: 'Orca is naming this chat from the conversation.' }
      : {
          text: 'Orca could not name this chat now. Send /rename <name> to name it yourself.',
          tone: 'warning'
        }
  }
  const name = argument.slice(0, MAX_NAME_LENGTH)
  return (await host.rename(sessionId, name).catch(() => false))
    ? { text: `Renamed this chat to "${name}".` }
    : { text: 'Orca could not rename this chat. Try again from its tab menu.', tone: 'warning' }
}

async function setFast(
  host: ClaudeChatCommandHost,
  sessionId: string,
  clientOperationId: string,
  argument: string
): Promise<{ text: string; tone?: string }> {
  const word = argument.toLowerCase()
  const on =
    word === '' ? !host.fastMode(sessionId) : word === 'on' ? true : word === 'off' ? false : null
  if (on === null) {
    return { text: 'Usage: /fast, /fast on or /fast off.', tone: 'warning' }
  }
  const result = await host
    .setFastMode(sessionId, clientOperationId, on)
    .catch((error: unknown) => ({
      ok: false as const,
      reason: errorMessage(error)
    }))
  return result.ok
    ? { text: `Fast mode is ${on ? 'on' : 'off'} for this chat.` }
    : {
        text: `Orca could not turn fast mode ${on ? 'on' : 'off'} for this chat: ${result.reason}`,
        tone: 'warning'
      }
}

/** Null leaves the send untouched (it goes to Claude). Otherwise Orca writes its row and answers
 *  the send as accepted; a retried send gets the first answer. Nothing reaches Claude then. */
export async function interceptClaudeChatCommand(
  host: ClaudeChatCommandHost,
  params: SendLike,
  ledger: OrcaCommandReplyLedger = orcaCommandReplies,
  confirmations: SettingsConfirmations = settingsConfirmations
): Promise<Reply | null> {
  const text = soleText(params)
  const { sessionId, clientOperationId } = params.envelope
  // Only a slash command is ours to look at: anything else never reads the chat's record.
  if (text === null || !parseChatSlashCommand(text) || host.provider(sessionId) !== 'claude') {
    return null
  }
  // A retried send replays its first answer before anything else is decided again.
  const earlier = ledger.peek(sessionId, clientOperationId)
  if (earlier) {
    return earlier
  }
  const decided = plan(host, params, text, confirmations)
  if (!decided || decided.kind === 'pass') {
    return null
  }
  return ledger.once(sessionId, clientOperationId, async () => {
    const answer = await decided.run()
    const notice = await host
      .appendOrcaNotice(sessionId, `${ROW_PREFIX}${clientOperationId}`, answer.text, answer.tone)
      .catch(() => null)
    if (!notice) {
      return {
        ok: false as const,
        refusal: refuseUnclassified(
          'structured_agent_session_unsupported',
          'Orca could not record its answer to this command in this chat'
        )
      }
    }
    return acceptedOrcaCommandReply(clientOperationId, notice)
  })
}
