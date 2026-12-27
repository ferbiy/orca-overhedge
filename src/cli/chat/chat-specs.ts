// Overhedge: `orca chat list | send | reply` (upstream's `orca chat rename` stays its own). See
// OVERHEDGE.md, "Send to any chat by name".
import type { CommandSpec } from '../discovery/command-spec'
import type { HandlerGroup } from '../dispatch/handler-group-manifest'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { EXTERNAL_INBOX_COMMAND_SPECS, EXTERNAL_INBOX_HANDLER_KEYS } from './external-inbox-specs'
import {
  ACCOUNT_RULE_COMMAND_SPECS,
  ACCOUNT_RULE_HANDLER_KEYS
} from '../accounts/account-rule-specs'
import {
  UPDATE_NOTICE_COMMAND_SPECS,
  UPDATE_NOTICE_HANDLER_KEYS
} from '../update-notices/update-notice-specs'

export const OVERHEDGE_CHAT_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['chat', 'list'],
    summary:
      'List the open chats and agent terminals you can message, on this host and its paired servers',
    usage: 'orca chat list [--host <host>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'host'],
    notes: [
      'A chat shows the name its user gave it (/rename or an Orca rename); one nobody named shows "(untitled)" and its Orca title.',
      '--host keeps one host: local, a paired server by name or id.',
      'Each row ends with the address `orca chat send --to` takes to reach exactly that chat.'
    ],
    examples: ['orca chat list', 'orca chat list --host orca-ide --json']
  },
  {
    path: ['chat', 'send'],
    summary: 'Message an open chat by its name, on this host or a paired server',
    usage:
      'orca chat send --to <name|name@host|orca_session_id:<id>[@host]|term_...[@host]> (--body <text> | --body-file <path|->) [--subject <text>] [--type status|question|handoff] [--via <computer>] [--queue] [--dry-run] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'to',
      'body',
      'body-file',
      'subject',
      'type',
      'dry-run',
      'queue',
      'via',
      'from',
      'retry-request'
    ],
    identityFlagRoles: { from: 'caller' },
    notes: [
      'A name matches the name the user gave a chat, exactly and in any case; only if no chat has that name is its Orca title tried. When several chats match, nothing is sent and their addresses are listed.',
      'A chat on this host gets local mail; one on a server this host paired gets peer mail (as orchestration send --on). A host this one has not paired is refused: a server cannot reach a Mac chat yet.',
      '--type status (default, nothing expected back), question (an answer expected) or handoff. The receiver answers with orca chat reply --id <message id>.',
      'The message is at most 4000 characters of plain text and must not start with /. --dry-run shows the chat and route and sends nothing.',
      'A server this host is not paired with is reached through a computer paired with both (hub relay): address the chat as orca_session_id:<id>@<server>; --via names the computer when more than one is connected. The first message from this server to that one waits for a person on the computer to allow it.',
      '--queue (hub relay only) lets the message wait up to 24 h for the relaying computer; it reports queued, and you get a notice if it expires.',
      'Limits: 10 messages per 10 min and 60 per hour to one chat; past them nothing is sent and the wait is shown.'
    ],
    examples: [
      'orca chat send --to maestro --body "Build is green" --dry-run',
      'orca chat send --to "release notes@orca-ide" --type question --body "Which version ships?"'
    ]
  },
  {
    path: ['chat', 'reply'],
    summary: 'Reply to a message a chat sent you',
    usage: 'orca chat reply --id <msg_id> (--body <text> | --body-file <path|->) [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'body', 'body-file', 'from', 'retry-request'],
    identityFlagRoles: { from: 'caller' },
    notes: ['The same as orca orchestration reply: the reply goes back the way the message came.']
  },
  ...EXTERNAL_INBOX_COMMAND_SPECS,
  ...ACCOUNT_RULE_COMMAND_SPECS,
  ...UPDATE_NOTICE_COMMAND_SPECS
]

export const OVERHEDGE_CHAT_HANDLER_GROUP: HandlerGroup = {
  name: 'overhedge-chat',
  keys: [
    'chat list',
    'chat send',
    'chat reply',
    ...EXTERNAL_INBOX_HANDLER_KEYS,
    ...ACCOUNT_RULE_HANDLER_KEYS,
    ...UPDATE_NOTICE_HANDLER_KEYS
  ],
  load: async () => (await import('./chat-commands.js')).OVERHEDGE_CHAT_HANDLERS
}
