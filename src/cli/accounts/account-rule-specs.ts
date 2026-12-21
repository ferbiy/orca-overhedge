// Overhedge: `orca account rule add|list|rm|settings`. Routed through the fork's chat handler
// group (chat-specs.ts), so no upstream dispatch file changes. See OVERHEDGE.md, "Account rules".
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'
import type { CommandSpec } from '../discovery/command-spec'

export const ACCOUNT_RULE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['account', 'rule', 'add'],
    summary:
      'Move a Claude chat to another account by itself: on a usage limit, at a time, or at a usage level',
    usage:
      'orca account rule add --chat <orca-session-id|terminal:<pane>|default> (--on-limit 5h|weekly|any | --at <time> | --cron "<m h dom mon dow>" | --at-usage 5h:<percent>|weekly:<percent>) --to <account|next> [--then <account>]... [--json]',
    allowedFlags: [
      ...LOCAL_COMMAND_FLAGS,
      'chat',
      'on-limit',
      'at',
      'cron',
      'at-usage',
      'to',
      'then'
    ],
    repeatableFlags: ['then'],
    notes: [
      'A chat id is an Orca session id (in a Claude chat: $ORCA_AGENT_SESSION_ID) or terminal:<pane> (in an Orca terminal: terminal:$ORCA_PANE_KEY). `default` makes an on-limit rule for every Claude chat on this host without one of its own.',
      "--to names an account (its id or full email) or `next`: the next account in the host account order that is signed in, not paused, not at its limit and keeps the chat's hooks. --then lists accounts tried after --to, in order.",
      "--on-limit: when the chat stops on that limit (5h, weekly or any), it is moved and continued on the new account. A new on-limit or at-usage rule replaces the chat's earlier one of the same kind.",
      "--at: once, at an ISO time (2026-12-21T14:00Z), a clock time on this host (14:00, the next one) or a delay (+30m, +2h). --cron: repeating, on this host's clock.",
      "--at-usage 5h:90 moves the chat when its account reaches 90 % of the 5-hour window (weekly:80 for the weekly one); Orca reads that account's usage every few minutes while such a rule exists.",
      'A switch happens between turns, never mid-answer. Claude Code keeps session timers (CronCreate, /loop) in memory, so a switch drops them; Orca asks the chat to make them again, or says how many were lost.',
      'Only the owner of this host can add or remove rules: a teammate or team access key cannot.'
    ],
    examples: [
      'orca account rule add --chat "$ORCA_AGENT_SESSION_ID" --on-limit 5h --to next',
      'orca account rule add --chat "$ORCA_AGENT_SESSION_ID" --on-limit any --to me@work.example --then team@example.com',
      'orca account rule add --chat "terminal:$ORCA_PANE_KEY" --at 18:00 --to me@work.example',
      'orca account rule add --chat "$ORCA_AGENT_SESSION_ID" --at-usage 5h:90 --to next',
      'orca account rule add --chat default --on-limit any --to next'
    ]
  },
  {
    path: ['account', 'rule', 'list'],
    summary: "List this host's account rules, its rule settings and recent switches",
    usage: 'orca account rule list [--chat <id>] [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'chat'],
    notes: ["With --chat, only that chat's rules and switches (and the default rules)."]
  },
  {
    path: ['account', 'rule', 'rm'],
    summary: 'Cancel account rules',
    usage: 'orca account rule rm (--id <rule-id>... | --chat <id>) [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'id', 'chat'],
    repeatableFlags: ['id'],
    notes: ['--chat removes every rule of that chat (or `default`).']
  },
  {
    path: ['account', 'rule', 'settings'],
    summary: 'Show or change how automatic account switches behave on this host',
    usage:
      'orca account rule settings [--allowed <account,...>|any] [--mail off|coordinators|all] [--follow-limits auto|on|off] [--notify on|off] [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'allowed', 'mail', 'follow-limits', 'notify'],
    notes: [
      "--allowed: chats may only be moved (by hand or automatically) to these accounts; `any` lifts the limit (the default). A move is also refused when the target account lacks a hook the chat's account has.",
      '--mail: agent mail to a chat that was switched automatically: off, coordinators (chats that dispatched workers; the default) or all.',
      '--follow-limits: pinned chats without a rule of their own move to the next account on a limit. auto (default) does so while automatic account switching is on in Settings.',
      '--notify: a desktop notification for each switch (on by default).'
    ]
  }
]

export const ACCOUNT_RULE_HANDLER_KEYS = ACCOUNT_RULE_COMMAND_SPECS.map((spec) =>
  spec.path.join(' ')
)
