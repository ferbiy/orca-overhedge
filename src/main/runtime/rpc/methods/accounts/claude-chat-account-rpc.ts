// Overhedge: wires the Claude per-chat account commands into the runtime RPC surface.
import { z } from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import {
  describeChatAccount,
  NO_MANAGED_ACCOUNTS,
  runClaudeChatMigration
} from '../../../../claude-accounts/chat-pins/claude-chat-account-commands'
import {
  ORCA_ACCOUNT_USAGE,
  parseAccountSlashCommand,
  type AccountSlashCommand
} from '../../../../claude-accounts/chat-pins/claude-chat-account-slash'
import type { StructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-host'
import { getStructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import {
  acceptedOrcaCommandReply,
  orcaCommandReplies,
  orcaNotices
} from '../../../../native-chat/agent-session-wire/orca-commands/structured-agent-session-orca-notice'
import { refuseUnclassified } from '../../../../../shared/agent-session/failures/agent-session-wire-refusals'
import { defineMethod, type RpcContext } from '../../core'
import type { OrcadFeature } from '../../startup/orcad-readiness'
import { runClaudeChatMigrationWithRestarts } from '../../../../claude-accounts/terminal-restart/claude-terminal-migration'
import { terminalRestartPort } from './claude-terminal-restart-port'
import { claudeChatDirectory, depsFor } from './claude-chat-account-deps'
import { CLAUDE_ACCOUNT_RULE_METHODS } from './claude-account-rules-rpc'
import { denyRpcMethodForCaller, OWNER_RPC_CALLER_SCOPE } from '../../callers/rpc-caller-scope'
import { claudeChatAccountsView } from '../../../../claude-accounts/chat-pins/claude-chat-account-view'
import { ClaudeChatAccountsParams } from '../../../../../shared/rpc-contract/claude-chat-accounts-params'
import type { ClaudeChatAccountsResult } from '../../../../../shared/claude-accounts/claude-chat-accounts-view'
import { gateClaudeChatMigration } from '../../../../claude-accounts/account-rules/account-switch-manual-gate'
import { errorMessage } from '../../../../../shared/errors/error-message'

const MIGRATE_METHOD = 'accounts.migrateClaudeChats'

type SendParamsLike = {
  envelope: { sessionId: string; clientOperationId: string }
  body: { blocks: readonly { type: string; text?: string }[] }
}

/** What a pin change from chat needs: the permission `accounts.migrateClaudeChats` needs. The whole
 *  command is refused without it (not narrowed to this chat), the safer of the two choices. */
function moveDenial(ctx: RpcContext): string | null {
  return denyRpcMethodForCaller(
    ctx.callerScope ?? OWNER_RPC_CALLER_SCOPE,
    MIGRATE_METHOD,
    'accounts-admin',
    'not-shared'
  )
    ? 'This client may not change Claude accounts (it lacks the accounts-admin permission). Nothing changed.'
    : null
}

/** The reply text for a command, applying the pin change when it is one. */
async function runAccountCommand(
  command: AccountSlashCommand,
  sessionId: string,
  ctx: RpcContext,
  host: StructuredAgentSessionHost
): Promise<string> {
  if (command.kind === 'usage') {
    return ORCA_ACCOUNT_USAGE
  }
  const deps = depsFor(ctx, host)
  const accounts = deps?.router.savedAccounts() ?? []
  const record = host.deps.store.getRecord(sessionId)
  if (!deps || accounts.length === 0 || !record) {
    return NO_MANAGED_ACCOUNTS
  }
  if (command.kind === 'show') {
    return describeChatAccount(deps, record, accounts)
  }
  const denial = moveDenial(ctx)
  if (denial) {
    return denial
  }
  const scope = command.withWorkers ? { withWorkersOf: [sessionId] } : { chatIds: [sessionId] }
  const request =
    command.kind === 'unpin' ? { unpin: true, ...scope } : { to: command.to, ...scope }
  const refused = await gateClaudeChatMigration(deps, request)
  return (refused ?? runClaudeChatMigration(deps, request).lines).join('\n')
}

/** Handles `/orca-account` and `/orca-migrate` typed into a Claude chat before they reach Claude.
 *  Returns null for every other message, which then goes through the normal send. Once a command
 *  is recognised it never falls through to Claude: its row is written first (so a failure there
 *  changes nothing and refuses the send), then the pin change runs and the row is revised. */
export async function interceptClaudeAccountSlashCommand(
  params: SendParamsLike,
  ctx: RpcContext,
  host: StructuredAgentSessionHost
) {
  const blocks = params.body.blocks
  if (blocks.length !== 1 || blocks[0].type !== 'text' || typeof blocks[0].text !== 'string') {
    return null
  }
  const command = parseAccountSlashCommand(blocks[0].text)
  const { sessionId, clientOperationId } = params.envelope
  if (!command || host.deps.store.getRecord(sessionId)?.provider !== 'claude') {
    return null
  }
  return orcaCommandReplies.once(sessionId, clientOperationId, async () => {
    const rowId = `overhedge-account:${clientOperationId}`
    const writeNotice = orcaNotices(host)
    const changes = command.kind === 'move' || command.kind === 'unpin'
    const first = changes
      ? "Changing this chat's Claude account\u2026"
      : await runAccountCommand(command, sessionId, ctx, host)
    const notice = await writeNotice(sessionId, rowId, first).catch(() => null)
    if (!notice) {
      return {
        ok: false as const,
        refusal: refuseUnclassified(
          'structured_agent_session_unsupported',
          'Orca could not record its answer to this command in this chat, so nothing changed'
        )
      }
    }
    if (!changes) {
      return acceptedOrcaCommandReply(clientOperationId, notice)
    }
    let text: string
    try {
      text = await runAccountCommand(command, sessionId, ctx, host)
    } catch (error) {
      text = `Orca could not finish changing this chat's Claude account (${errorMessage(error)}). Run /orca-account to see where it stands.`
    }
    // Never leave the interim "Changing ..." row as the last word: retry once, then a short final row.
    const settled =
      (await writeNotice(sessionId, rowId, text).catch(() => null)) ??
      (await writeNotice(
        sessionId,
        rowId,
        "Orca could not record the result here. Run /orca-account to see this chat's Claude account."
      ).catch(() => null))
    return acceptedOrcaCommandReply(clientOperationId, settled ?? notice)
  })
}

const MigrateParams = lazyZodSchema(() =>
  z
    .object({
      to: z.string().min(1).max(512).optional(),
      unpin: z.boolean().optional(),
      chatIds: z.array(z.string().min(1).max(512)).max(512).optional(),
      withWorkersOf: z.array(z.string().min(1).max(512)).max(64).optional(),
      allOn: z.string().min(1).max(512).optional(),
      inWorkspaces: z.array(z.string().min(1).max(1024)).max(256).optional(),
      dryRun: z.boolean().optional(),
      restart: z.boolean().optional(),
      yes: z.boolean().optional(),
      timeoutSeconds: z.number().int().min(0).max(3600).optional()
    })
    .strict()
)

const CLAUDE_CHAT_ACCOUNT_METHOD_DEFINITIONS = [
  // Read-only: the chat header's Account pill. `canChange` says whether this caller may move them.
  defineMethod({
    name: 'accounts.claudeChatAccounts',
    permission: 'workspace',
    share: 'not-shared',
    params: ClaudeChatAccountsParams,
    handler: async (params, ctx): Promise<ClaudeChatAccountsResult & { canChange: boolean }> => {
      const host = getStructuredAgentSessionHost()
      const deps = host ? depsFor(ctx, host) : null
      const view = deps ? claudeChatAccountsView(deps, params.chatIds) : { accounts: [], chats: [] }
      return { ...view, canChange: moveDenial(ctx) === null }
    }
  }),
  defineMethod({
    name: 'accounts.migrateClaudeChats',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: MigrateParams,
    handler: async (params, ctx) => {
      const host = getStructuredAgentSessionHost()
      const deps = host ? depsFor(ctx, host) : null
      if (!host || !deps) {
        return {
          ok: false,
          lines: [
            'Claude chat sessions or managed Claude accounts are not available on this host.'
          ],
          moved: []
        }
      }
      const refused = await gateClaudeChatMigration(deps, params)
      if (refused) {
        return { ok: false, lines: refused, moved: [] }
      }
      const { ok, lines, moved, plan, accounts } = await runClaudeChatMigrationWithRestarts(
        { ...deps, directory: claudeChatDirectory(host, ctx) },
        params,
        params.restart === true ? terminalRestartPort(ctx) : null,
        ctx.signal
      )
      // `plan`/`accounts` feed the Move dialog; the CLI prints only `lines`.
      return { ok, lines, moved, ...(plan ? { plan } : {}), ...(accounts ? { accounts } : {}) }
    }
  })
]

/** Registered beside upstream's ACCOUNT_METHODS (accounts.ts is at its line cap), with the same
 *  `accounts` readiness upstream gives its own account methods. */
export const CLAUDE_CHAT_ACCOUNT_METHODS = [
  ...CLAUDE_CHAT_ACCOUNT_METHOD_DEFINITIONS,
  ...CLAUDE_ACCOUNT_RULE_METHODS
].map((method) => ({
  ...method,
  requires: ['accounts'] satisfies OrcadFeature[]
}))
