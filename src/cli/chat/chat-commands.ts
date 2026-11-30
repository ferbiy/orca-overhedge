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
import {
  CHAT_MESSAGE_TYPES,
  ChatSendRefusal,
  filterChatDirectory,
  formatChatCandidates,
  formatChatSendReceipt,
  isChatMessageType,
  runChatSend,
  type ChatSendMail
} from './chat-send'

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
  const from = await resolveOrchestrationTerminalHandle(flags, cwd, client, 'from')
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

export const OVERHEDGE_CHAT_HANDLERS: Record<string, CommandHandler> = {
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
          dryRun: ctx.flags.has('dry-run')
        },
        {
          directory: (options) => readDirectory(ctx, options),
          send: (mail) => sendMail(ctx, mail)
        }
      )
      print(ctx.json, receipt, formatChatSendReceipt(receipt))
    } catch (error) {
      throw asCliError(error)
    }
  },
  // A thin wrapper: a reply goes back the way the message came, whichever host sent it.
  'chat reply': async (ctx) => {
    const { ORCHESTRATION_INBOX_HANDLERS } =
      await import('../orchestration/messages/message-inbox-handlers.js')
    await ORCHESTRATION_INBOX_HANDLERS['orchestration reply']!(ctx)
  }
}
