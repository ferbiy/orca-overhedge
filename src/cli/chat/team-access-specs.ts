// Overhedge: CLI specs of the team orchestrators setup (`orca chat team-access`, `orca chat
// team-orchestrator`), run by the shared server's host user. See OVERHEDGE.md, "Team orchestrators".
import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

const HOST_ONLY =
  'Runs as this host user outside Orca chats: calls from an agent session, a paired device, a phone or a teammate are refused.'

export const TEAM_ACCESS_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['chat', 'team-access', 'add'],
    summary: "Create one person's team access (principal team-<person>) and write its access file",
    usage:
      'orca chat team-access add --person <name> --endpoint <ws://host:port> --server <name> --out <file> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'person', 'endpoint', 'server', 'out'],
    notes: [
      'The access file (owner-only, 0600, must not exist) holds the team key, the endpoint of this server and E2EE key; hand it to that person only. The host keeps only the key hash.',
      'A team key can read the status of the orchestrators routed to that person and message them; nothing else. Approve routes with `orca chat external-route add --principal team-<person>`; maestro is always refused.',
      HOST_ONLY
    ]
  },
  {
    path: ['chat', 'team-access', 'rotate'],
    summary: "Replace one person's team key and write a new access file",
    usage:
      'orca chat team-access rotate --person <name> --endpoint <ws://host:port> --server <name> --out <file> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'person', 'endpoint', 'server', 'out'],
    notes: ['The old key stops working at once, and its open connections close.', HOST_ONLY]
  },
  {
    path: ['chat', 'team-orchestrator', 'set'],
    summary: "Name a routed orchestrator's owner and project for teammates",
    usage:
      'orca chat team-orchestrator set --chat <name|orca_session_id:<id>> --owner <person> [--project <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'chat', 'owner', 'project'],
    notes: [
      'The owner is notified on their own Orca when a teammate messages this orchestrator. maestro is refused.',
      HOST_ONLY
    ]
  },
  {
    path: ['chat', 'team-orchestrator', 'remove'],
    summary: "Forget a routed orchestrator's owner and project",
    usage: 'orca chat team-orchestrator remove --chat <name|orca_session_id:<id>> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'chat'],
    notes: [HOST_ONLY]
  }
]
