// Overhedge: `agentSession.remoteControl`, the chat header's Remote Control button. It reads the
// chat's state from the same registry `/rc` uses and turns it on or off through the same row-and-run
// step, so the button and the slash command behave identically (both write the chat's status row).
// See OVERHEDGE.md, "Remote Control button".
import { randomUUID } from 'node:crypto'
import { defineMethod } from '../../../runtime/rpc/core'
import { requireStructuredSessionHost } from '../../../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-gate'
import {
  claudeRemoteControl,
  type ClaudeRemoteControlRegistry
} from '../../../claude/remote-control/claude-remote-control-registry'
import type { ClaudeRemoteControlCommand } from '../../../claude/remote-control/claude-remote-control'
import { getClaudeProfileRouter } from '../../../claude-accounts/profiles/routing/claude-profile-installed-router'
import { acquiredManagedAccountId } from '../../../claude-accounts/chat-pins/claude-chat-account-current'
import {
  claudeAccountLabel,
  pinnedClaudeAccountForChat
} from '../../../claude-accounts/chat-pins/claude-chat-account-pins'
import type { ClaudeManagedAccount } from '../../../../shared/agent-accounts/managed-account-types'
import {
  OVERHEDGE_REMOTE_CONTROL_METHOD,
  OverhedgeRemoteControlParams,
  type OverhedgeRemoteControlAction,
  type OverhedgeRemoteControlAnswer
} from '../../../../shared/rpc-contract/overhedge-remote-control-params'
import {
  orcaCommandHost,
  REMOTE_CONTROL_ROW_PREFIX,
  startRemoteControlCommand,
  type RemoteControlInterceptHost
} from './structured-agent-session-remote-control'

export type RemoteControlRequest = {
  sessionId: string
  action: OverhedgeRemoteControlAction
  name?: string
}

export type RemoteControlRpcDeps = {
  registry?: ClaudeRemoteControlRegistry
  /** The label of the account the chat's Claude runs on, if Orca manages it. */
  accountOf?: (sessionId: string) => string | undefined
  /** A fresh row id per button press (`/rc` uses the send's client operation id). */
  newRowId?: () => string
}

export const REMOTE_CONTROL_ROW_UNWRITABLE =
  'Orca could not record Remote Control in this chat, so nothing was changed. Try again.'

/** A name as `/rc on <name>` takes it: one line, trimmed; empty means Claude's own default. */
export function remoteControlSessionName(name: string | undefined): string | undefined {
  const line = name?.replace(/\s+/gu, ' ').trim()
  return line ? line : undefined
}

function commandFor(request: RemoteControlRequest): ClaudeRemoteControlCommand {
  if (request.action === 'disable') {
    return { action: 'disable' }
  }
  if (request.action === 'status') {
    return { action: 'status' }
  }
  const name = remoteControlSessionName(request.name)
  return name ? { action: 'enable', name } : { action: 'enable' }
}

/** Status reads the registry; on/off write the chat's row first, start the toggle and answer at
 *  once (`starting` while Claude works on it). The revised row tells open clients to read again. */
export async function answerRemoteControlRequest(
  host: Pick<RemoteControlInterceptHost, 'sessionAgent' | 'appendOrcaNotice'>,
  request: RemoteControlRequest,
  deps: RemoteControlRpcDeps = {}
): Promise<OverhedgeRemoteControlAnswer> {
  const registry = deps.registry ?? claudeRemoteControl
  const { sessionId } = request
  if (host.sessionAgent(sessionId) !== 'claude') {
    throw new Error('Remote Control is available in Claude chats only.')
  }
  const account = deps.accountOf?.(sessionId)
  const withAccount = (answer: OverhedgeRemoteControlAnswer): OverhedgeRemoteControlAnswer =>
    account ? { ...answer, account } : answer
  if (request.action !== 'status') {
    const rowId = `${REMOTE_CONTROL_ROW_PREFIX}button:${(deps.newRowId ?? randomUUID)()}`
    const notice = await startRemoteControlCommand(
      host,
      sessionId,
      rowId,
      commandFor(request),
      registry
    )
    if (!notice) {
      return withAccount({ state: 'error', error: REMOTE_CONTROL_ROW_UNWRITABLE })
    }
  }
  return withAccount(registry.snapshot(sessionId))
}

/** The account a chat's live Claude runs on (what it acquired), else the one it would start on. */
export function remoteControlAccountLabel(
  router: {
    pointerPath: string
    savedAccounts(): readonly ClaudeManagedAccount[]
    selectedProfile(): { accountId: string } | null
  },
  record: { sessionId: string; provider: string; acquiredAccount?: unknown }
): string | undefined {
  const accounts = router.savedAccounts()
  if (accounts.length === 0) {
    return undefined
  }
  const accountId =
    acquiredManagedAccountId(record) ??
    pinnedClaudeAccountForChat(router, record.sessionId)?.accountId ??
    router.selectedProfile()?.accountId
  const account = accounts.find((entry) => entry.id === accountId)
  return account ? claudeAccountLabel(account) : undefined
}

export const STRUCTURED_AGENT_SESSION_REMOTE_CONTROL_METHODS = [
  defineMethod({
    name: OVERHEDGE_REMOTE_CONTROL_METHOD,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none' } },
    share: 'not-shared',
    params: OverhedgeRemoteControlParams,
    handler: async (params, ctx): Promise<OverhedgeRemoteControlAnswer> => {
      const host = requireStructuredSessionHost(ctx, params.sessionId, params.action === 'status')
      return answerRemoteControlRequest(orcaCommandHost(host), params, {
        accountOf: (sessionId) => {
          const router = getClaudeProfileRouter()
          const record = host.deps.store.getRecord(sessionId)
          try {
            return router && record ? remoteControlAccountLabel(router, record) : undefined
          } catch {
            // The account line is a hint; a failed read must not fail the toggle.
            return undefined
          }
        }
      })
    }
  })
]
