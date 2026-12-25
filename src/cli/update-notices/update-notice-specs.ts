import { LOCAL_COMMAND_FLAGS } from '../arguments/args'
import type { CommandSpec } from '../discovery/command-spec'

export const UPDATE_NOTICE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['update-notices', 'path'],
    summary: 'Print the folder where a tool on this host tells Orca about its updates',
    usage: 'orca update-notices path [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    notes: [
      'For authors of other tools: write <id>.json there and Orca shows the update to the person. The format is in docs/reference/update-notices.md of the Orca repository.',
      'Creates the folder, readable only by you, when it is missing. Orca does not have to be running.',
      'The folder belongs to one user of this host and one Orca data folder (ORCA_USER_DATA_PATH names another).',
      'Only a person can start an update, in the Orca window; there is no command for it.'
    ],
    examples: ['dir="$(orca update-notices path)"']
  }
]

export const UPDATE_NOTICE_HANDLER_KEYS = UPDATE_NOTICE_COMMAND_SPECS.map((spec) =>
  spec.path.join(' ')
)
