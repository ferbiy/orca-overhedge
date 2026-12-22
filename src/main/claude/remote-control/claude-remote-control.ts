// overhedge: Claude Code Remote Control for structured (chat) Claude sessions.
// Stream-json Claude does not register /remote-control, but accepts the `remote_control` control
// request; the Agent SDK exposes it as the undeclared Query.enableRemoteControl.

import type { ClaudeControlQuery } from '../sdk-transport/claude-agent-sdk-control-requests'
import type { AgentSessionSlashCommand } from '../../../shared/agent-session/agent-session-wire'
import type {
  OrcaSlashArguments,
  WithOrcaSlashArguments
} from '../../../shared/native-chat/input/composer/orca-command-arguments'

export type ClaudeRemoteControlCommand =
  | { action: 'enable'; name?: string }
  | { action: 'disable' }
  | { action: 'status' }
  /** `/rc` or `/remote-control` with arguments Orca cannot read: answered with how to use it. */
  | { action: 'usage' }

// `.` never matches a line break, so the whole command sits on one line.
const COMMAND = /^\/(?:remote-control|rc)(?:[ \t]+(.*))?$/u
/** The message starts with the command word, on any number of lines. */
const ADDRESSED = /^\/(?:remote-control|rc)(?:\s|$)/u
const NAMED = /^on[ \t]+(.+)$/iu
const MAX_NAME_LENGTH = 200
/** Words a person likely meant as an action, not as a session name. */
const NOT_NAMES = new Set(['start', 'enable', 'disable', 'help'])

export const CLAUDE_REMOTE_CONTROL_USAGE =
  'Usage: /rc (or /remote-control) [on [name] | <name> | off | status], on one line. A name is at most 200 characters.'

/** The command when the whole message is `/rc` or `/remote-control`, alone or followed by `on`,
 *  `off`, `stop`, `status`, `on <name>` or `<name>`. A message addressed to the command that does
 *  not read as one of those (several lines, a too long name, `start`) is `usage`, so it never
 *  reaches Claude, which does not know the command. Null when the message is not the command. */
export function parseClaudeRemoteControlCommand(text: string): ClaudeRemoteControlCommand | null {
  const trimmed = text.trim()
  if (!ADDRESSED.test(trimmed)) {
    return null
  }
  const match = COMMAND.exec(trimmed)
  if (!match) {
    return { action: 'usage' }
  }
  const argument = (match[1] ?? '').trim()
  const word = argument.toLowerCase()
  if (word === '' || word === 'on') {
    return { action: 'enable' }
  }
  if (word === 'off' || word === 'stop') {
    return { action: 'disable' }
  }
  if (word === 'status') {
    return { action: 'status' }
  }
  const name = (NAMED.exec(argument)?.[1] ?? argument).trim()
  return name.length > 0 && name.length <= MAX_NAME_LENGTH && !NOT_NAMES.has(name.toLowerCase())
    ? { action: 'enable', name }
    : { action: 'usage' }
}

export type ClaudeRemoteControlResponse = {
  session_url?: string
  connect_url?: string
  environment_id?: string
  bridge_session_id?: string
}

const text = (entry: unknown): string | undefined => (typeof entry === 'string' ? entry : undefined)

/** Keep only the reported URL and ids; other fields are not used. */
function readRemoteControlResponse(value: unknown): ClaudeRemoteControlResponse {
  if (value === null || typeof value !== 'object') {
    return {}
  }
  const sessionUrl = text('session_url' in value ? value.session_url : undefined)
  const connectUrl = text('connect_url' in value ? value.connect_url : undefined)
  const environmentId = text('environment_id' in value ? value.environment_id : undefined)
  const bridgeSessionId = text('bridge_session_id' in value ? value.bridge_session_id : undefined)
  return {
    ...(sessionUrl === undefined ? {} : { session_url: sessionUrl }),
    ...(connectUrl === undefined ? {} : { connect_url: connectUrl }),
    ...(environmentId === undefined ? {} : { environment_id: environmentId }),
    ...(bridgeSessionId === undefined ? {} : { bridge_session_id: bridgeSessionId })
  }
}

/** Runtime check: enableRemoteControl is absent from Query's declaration (the kept-agent query
 * over the relay has it too). */
export function claudeQueryRemoteControl(
  query: ClaudeControlQuery
): ((enabled: boolean, name?: string) => Promise<ClaudeRemoteControlResponse>) | null {
  const enable = 'enableRemoteControl' in query ? query.enableRemoteControl : null
  return typeof enable === 'function'
    ? async (enabled, name) => readRemoteControlResponse(await enable.call(query, enabled, name))
    : null
}

export type ClaudeRemoteControlRequest = (
  enabled: boolean,
  name?: string,
  options?: { timeoutMs?: number }
) => Promise<ClaudeRemoteControlResponse>

/** What the fork adds to upstream's ClaudeControlSurface (claude-agent-sdk-control-requests.ts). */
export type ClaudeRemoteControlSurface = { remoteControl?: ClaudeRemoteControlRequest }

/** The control surface's `remoteControl` entry, run under its request deadline (`run`, which may
 * hand over a relay query bound to that deadline). */
export function claudeRemoteControlControls(
  query: ClaudeControlQuery,
  run: <T>(
    subtype: string,
    invoke: (query: ClaudeControlQuery) => Promise<T>,
    timeoutMs?: number | null
  ) => Promise<T>
): ClaudeRemoteControlSurface {
  const remoteControl = claudeQueryRemoteControl(query)
  return remoteControl
    ? {
        remoteControl: (enabled, name, options) =>
          run(
            'remote_control',
            (timed) => (claudeQueryRemoteControl(timed) ?? remoteControl)(enabled, name),
            options?.timeoutMs
          )
      }
    : {}
}

// The composer offers these after `/rc ` (orca-command-arguments.ts); any other word is a name.
const REMOTE_CONTROL_ARGUMENTS: OrcaSlashArguments = {
  positions: [
    [
      {
        value: 'on',
        hint: '[name]',
        description: 'Turn Remote Control on; /rc <name> (any other word) also names the session'
      },
      { value: 'off', description: 'Turn Remote Control off' },
      { value: 'status', description: 'Show whether Remote Control is on' }
    ]
  ]
}

export const CLAUDE_REMOTE_CONTROL_SLASH_COMMANDS: (AgentSessionSlashCommand &
  WithOrcaSlashArguments)[] = [
  {
    name: 'remote-control',
    kind: 'command',
    description: 'Orca: turn Claude Code Remote Control on (off, status) for this chat',
    argumentHint: '[on [name]|<name>|off|status]',
    orcaArguments: REMOTE_CONTROL_ARGUMENTS
  },
  {
    name: 'rc',
    kind: 'command',
    description: 'Orca: alias for /remote-control',
    argumentHint: '[on [name]|<name>|off|status]',
    orcaArguments: REMOTE_CONTROL_ARGUMENTS
  }
]

// Subscribers compare catalogs by identity, so one reported catalog keeps one extended copy.
const extended = new WeakMap<AgentSessionSlashCommand[], AgentSessionSlashCommand[]>()

/** Live catalogs gain Orca's commands when the child can take the request; unknown stays unknown. */
export function withClaudeRemoteControlCommands(
  session:
    | {
        commands: { commands: AgentSessionSlashCommand[] | undefined }
        connection: { remoteControl?: unknown }
      }
    | undefined
): AgentSessionSlashCommand[] | undefined {
  const commands = session?.commands.commands
  if (commands === undefined || typeof session?.connection.remoteControl !== 'function') {
    return commands
  }
  const known = extended.get(commands)
  if (known) {
    return known
  }
  const names = new Set(commands.map((command) => command.name))
  const added = CLAUDE_REMOTE_CONTROL_SLASH_COMMANDS.filter((command) => !names.has(command.name))
  const result = added.length === 0 ? commands : [...commands, ...added]
  extended.set(commands, result)
  return result
}
