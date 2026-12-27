// Overhedge: `orca chat list | send | reply`. See OVERHEDGE.md, "Send to any chat by name".
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { RuntimeClientError } from '../runtime/connection/types'
import { readInjectedAgentSessionId } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import {
  CHAT_DIRECTORY_METHOD,
  parseChatDirectory,
  type ChatDirectory
} from '../../shared/chat-routing/chat-directory-contracts'
import { callOrchestrationMutation } from '../orchestration/recovery/mutation-request'
import { isDevCliInvocation } from '../orchestration/recovery/runtime-compatibility'
import { requirePeerMailCarrier } from '../orchestration/identity/agent-server-route'
import { resolveOrchestrationTerminalHandle } from '../orchestration/identity/terminal-identity'
import { chatListView, formatChatList } from './chat-list'
import { resolveChatSender } from './chat-sender'
import {
  CHAT_SEND_LIMIT_METHOD,
  HUB_RELAY_COMPUTERS_METHOD,
  type ChatSendLimitResult,
  type HubRelayComputersResult
} from '../../shared/chat-routing/chat-send-limit-contract'
import {
  CHAT_MESSAGE_TYPES,
  ChatSendRefusal,
  filterChatDirectory,
  formatChatCandidates,
  formatChatSendReceipt,
  isChatMessageType,
  runChatSend,
  type ChatSendLimitCall,
  type ChatSendMail
} from './chat-send'
import { EXTERNAL_INBOX_HANDLERS } from './external-inbox-commands'
import { ACCOUNT_RULE_HANDLERS } from '../accounts/account-rule'
import { UPDATE_NOTICE_HANDLERS } from '../update-notices/update-notices'

// Each paired server gets 8 s on the host; the host answers after the slowest.
const DIRECTORY_TIMEOUT_MS = 20_000

function print(json: boolean, value: unknown, text: string): void {
  console.log(json ? JSON.stringify({ ok: true, result: value }, null, 2) : text)
}

async function readDirectory(
  ctx: HandlerContext,
  options: { localOnly: boolean }
): Promise<ChatDirectory> {
  const answer = await ctx.client
    .call<unknown>(CHAT_DIRECTORY_METHOD, options.localOnly ? { localOnly: true } : {}, {
      timeoutMs: DIRECTORY_TIMEOUT_MS
    })
    .catch((error: unknown) => {
      if (error instanceof RuntimeClientError && error.code === 'method_not_found') {
        throw new RuntimeClientError(
          'incompatible_runtime',
          'The Orca running here has no chat directory yet (orca chat needs an Overhedge build with it). Use orca orchestration send --to <orca_session_id:...|term_...> [--on <server>] instead. Nothing was sent.'
        )
      }
      throw error
    })
  const directory = parseChatDirectory(answer.result)
  if (!directory) {
    throw new RuntimeClientError('invalid_response', 'The chat directory answer did not parse.')
  }
  return directory
}

function asCliError(error: unknown): unknown {
  if (!(error instanceof ChatSendRefusal)) {
    return error
  }
  const message = error.candidates?.length
    ? `${error.message}\n${formatChatCandidates(error.candidates)}`
    : error.message
  return new RuntimeClientError(
    error.code,
    message,
    error.candidates ? { candidates: error.candidates } : undefined
  )
}

// `--environment` would run the send on that server, as that server's sender; an agent's replies
// would then land there, never back here.
function refuseRemoteAgentSend(ctx: HandlerContext): void {
  if (
    ctx.client.isRemote &&
    (readInjectedAgentSessionId() || process.env.ORCA_AGENT_LAUNCH_TOKEN?.trim())
  ) {
    throw new RuntimeClientError(
      'agent_server_route_refused',
      'orca chat send routes from your own Orca: drop --environment and address the chat as <name>@<server>. Nothing was sent.'
    )
  }
}

async function sendMail(ctx: HandlerContext, mail: ChatSendMail): Promise<unknown> {
  const { flags, client, cwd } = ctx
  if (mail.on) {
    await requirePeerMailCarrier({ ...ctx, flags: new Map([...flags, ['on', mail.on]]) })
  }
  // Outside any Orca chat or terminal (deploy.sh), no sender instead of a guessed terminal.
  const from = await resolveChatSender(flags, mail.type, {
    env: process.env,
    resolve: () => resolveOrchestrationTerminalHandle(flags, cwd, client, 'from')
  })
  const result = await callOrchestrationMutation<unknown>(client, flags, 'orchestration.send', {
    from,
    to: mail.to,
    ...(mail.on ? { on: mail.on } : {}),
    ...(mail.onClient ? { onClient: mail.onClient } : {}),
    subject: mail.subject,
    body: mail.body,
    type: mail.type,
    // As `orchestration send`: pane keys survive remints; sessions authenticate by injected id.
    senderPaneKey:
      from === undefined || readInjectedAgentSessionId()
        ? undefined
        : process.env.ORCA_PANE_KEY || undefined,
    devMode: isDevCliInvocation()
  })
  return result.result
}

function isMethodNotFound(error: unknown): boolean {
  return error instanceof RuntimeClientError && error.code === 'method_not_found'
}

/** The host's send limits; a host without them (an older build) limits nothing. */
async function callChatSendLimit(
  ctx: HandlerContext,
  params: Record<string, unknown>
): Promise<ChatSendLimitResult | null> {
  const from = readInjectedAgentSessionId()
  const answer = await ctx.client
    .call<ChatSendLimitResult>(CHAT_SEND_LIMIT_METHOD, {
      ...params,
      ...(from ? { from: `orca_session_id:${from}` } : {})
    })
    .catch((error: unknown) => {
      if (isMethodNotFound(error)) {
        return null
      }
      throw error
    })
  return answer?.result ?? null
}

function chatSendLimit(ctx: HandlerContext): ChatSendLimitCall {
  return (params) => callChatSendLimit(ctx, { ...params, path: 'chat-send' })
}

async function hubComputers(
  ctx: HandlerContext
): Promise<HubRelayComputersResult['computers'] | null> {
  const answer = await ctx.client
    .call<HubRelayComputersResult>(HUB_RELAY_COMPUTERS_METHOD, {})
    .catch((error: unknown) => {
      if (isMethodNotFound(error)) {
        return null
      }
      throw error
    })
  return answer?.result.computers ?? null
}

export const OVERHEDGE_CHAT_HANDLERS: Record<string, CommandHandler> = {
  ...EXTERNAL_INBOX_HANDLERS,
  ...ACCOUNT_RULE_HANDLERS,
  ...UPDATE_NOTICE_HANDLERS,
  'chat list': async (ctx) => {
    const host = getOptionalStringFlag(ctx.flags, 'host')
    const localOnly = host !== undefined && ['local', 'here', 'this'].includes(host.toLowerCase())
    try {
      const view = chatListView(filterChatDirectory(await readDirectory(ctx, { localOnly }), host))
      print(ctx.json, view, formatChatList(view))
    } catch (error) {
      throw asCliError(error)
    }
  },
  'chat send': async (ctx) => {
    refuseRemoteAgentSend(ctx)
    const type = getOptionalStringFlag(ctx.flags, 'type') ?? 'status'
    if (!isChatMessageType(type)) {
      throw new RuntimeClientError(
        'invalid_argument',
        `--type is one of ${CHAT_MESSAGE_TYPES.join(', ')}. Nothing was sent.`
      )
    }
    const body = (await readTextOrFileFlag(ctx.flags, ctx.cwd, 'body', true)) ?? ''
    try {
      const receipt = await runChatSend(
        {
          to: getRequiredStringFlag(ctx.flags, 'to'),
          body,
          subject: getOptionalStringFlag(ctx.flags, 'subject'),
          type,
          dryRun: ctx.flags.has('dry-run'),
          queue: ctx.flags.has('queue'),
          via: getOptionalStringFlag(ctx.flags, 'via')
        },
        {
          directory: (options) => readDirectory(ctx, options),
          send: (mail) => sendMail(ctx, mail),
          limit: chatSendLimit(ctx),
          hubComputers: () => hubComputers(ctx)
        }
      )
      print(ctx.json, receipt, formatChatSendReceipt(receipt))
    } catch (error) {
      throw asCliError(error)
    }
  },
  // A thin wrapper: a reply goes back the way the message came, whichever host sent it.
  'chat reply': async (ctx) => {
    const id = getRequiredStringFlag(ctx.flags, 'id')
    const limit = { replyTo: id, path: 'chat-reply', route: 'reply' }
    const checked = await callChatSendLimit(ctx, { action: 'check', ...limit })
    if (checked && !checked.ok) {
      throw new RuntimeClientError(checked.code, checked.message)
    }
    const { ORCHESTRATION_INBOX_HANDLERS } =
      await import('../orchestration/messages/message-inbox-handlers.js')
    await ORCHESTRATION_INBOX_HANDLERS['orchestration reply']!(ctx)
    await callChatSendLimit(ctx, { action: 'record', ...limit }).catch(() => null)
  }
}
