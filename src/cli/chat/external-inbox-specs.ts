// Overhedge: CLI specs of the external inbox (`orca chat enqueue-external` and friends). See
// OVERHEDGE.md, "External inbox" and decisions/external-inbox/api.md.
import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { TEAM_ACCESS_COMMAND_SPECS } from './team-access-specs'

const HOST_ONLY =
  'Runs as this host user outside Orca chats: calls from an agent session, a paired device, a phone or a teammate are refused.'

export const EXTERNAL_INBOX_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['chat', 'external-capabilities'],
    summary: 'Show the external inbox version, limits and states this host supports',
    usage: 'orca chat external-capabilities [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'An older host answers incompatible_runtime: a helper must fail closed and keep its outbox.'
    ]
  },
  {
    path: ['chat', 'external-principal', 'add'],
    summary: 'Add an external inbox principal (an integration) and write its new key to a file',
    usage:
      'orca chat external-principal add --principal <name> [--source slack] --key-file <path> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'principal', 'source', 'key-file'],
    notes: [
      'The key file must not exist; it is created owner-only (0600). The host keeps only the key hash.',
      HOST_ONLY
    ]
  },
  {
    path: ['chat', 'external-principal', 'rotate'],
    summary: "Replace an external inbox principal's key",
    usage: 'orca chat external-principal rotate --principal <name> --key-file <new path> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'principal', 'key-file'],
    notes: [HOST_ONLY]
  },
  {
    path: ['chat', 'external-route', 'add'],
    summary: 'Approve a route: one principal to one native chat on this host',
    usage:
      'orca chat external-route add --route <id> --principal <name> --chat <name|orca_session_id:<id>> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'route', 'principal', 'chat'],
    notes: [
      'The chat is a name its user gave it (exactly, any case) or its orca_session_id address; titles are never used, several matches are refused, and terminals and agents other than Claude and Codex are refused.',
      'The route keeps the chat by its session: a rename changes nothing. /clear, a replacement or deletion fences the route until a rebind.',
      HOST_ONLY
    ]
  },
  {
    path: ['chat', 'external-route', 'rebind'],
    summary: 'Bind a route to a chat again under a new generation',
    usage:
      'orca chat external-route rebind --route <id> --chat <name|orca_session_id:<id>> [--carry] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'route', 'chat', 'carry'],
    notes: [
      'Input still owed to the old generation stays fenced (kept, not delivered); --carry moves it to the new generation, by your explicit choice.',
      HOST_ONLY
    ]
  },
  {
    path: ['chat', 'external-route', 'remove'],
    summary: 'Remove a route; its accepted records are kept',
    usage: 'orca chat external-route remove --route <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'route'],
    notes: [HOST_ONLY]
  },
  {
    path: ['chat', 'external-route', 'list'],
    summary: 'List external inbox routes',
    usage: 'orca chat external-route list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [HOST_ONLY]
  },
  {
    path: ['chat', 'enqueue-external'],
    summary: 'Durably accept external messages for one approved route',
    usage: 'orca chat enqueue-external --input-file <path|-> --key-file <path> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'input-file', 'key-file'],
    notes: [
      'The input is the version 1 request JSON (decisions/external-inbox/api.md); it is data only, never parsed as a command.',
      'Answers after the records are committed, before any turn: accepted is not read, and never processed.',
      'An identical retry answers the original receipt; any conflict refuses the whole request.',
      HOST_ONLY
    ]
  },
  {
    path: ['chat', 'external-status'],
    summary: 'Show where external inbox records stand',
    usage:
      'orca chat external-status (--receipt <id> | --route <id> --external-id <id>...) --key-file <path> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'receipt', 'route', 'external-id', 'key-file'],
    repeatableFlags: ['external-id'],
    notes: [
      'States: accepted_pending, held, submitted, turn_started, turn_finished, refused, fenced, outcome_unknown. A finished turn is no proof that what a message asked for was done.',
      HOST_ONLY
    ]
  },
  // Team orchestrators (OVERHEDGE.md): the host user's setup of team access.
  ...TEAM_ACCESS_COMMAND_SPECS
]

export const EXTERNAL_INBOX_HANDLER_KEYS = EXTERNAL_INBOX_COMMAND_SPECS.map((spec) =>
  spec.path.join(' ')
)
