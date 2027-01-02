<p align="center">
  <a href="https://overhedge.xyz"><img src="docs/overhedge/overhedge-logo.png" alt="Overhedge logo" width="96" height="96" /></a>
</p>

<h1 align="center">Orca, Overhedge fork</h1>

<p align="center">
  <b>Several Claude subscriptions in one Orca, chats that ask you for decisions and talk to each other,<br />and your ClickUp tasks inside Orca.</b>
</p>

<p align="center">
  <a href="https://github.com/stablyai/orca/releases/tag/v1.4.323"><img src="https://img.shields.io/badge/upstream-Orca%20v1.4.323-08C?style=flat-square" alt="Based on upstream Orca v1.4.323" /></a>
  <a href="https://github.com/ferbiy/orca-overhedge/releases/latest"><img src="https://img.shields.io/github/v/release/ferbiy/orca-overhedge?style=flat-square&label=release" alt="Latest fork release" /></a>
  <img src="https://img.shields.io/badge/patch-re--ported%20each%20release-6f42c1?style=flat-square" alt="Patch: re-ported onto each upstream release" />
  <a href="https://github.com/ferbiy/orca-clickup-tasks"><img src="https://img.shields.io/badge/plugin-ClickUp%20Tasks-7B68EE?style=flat-square" alt="Plugin: ClickUp Tasks" /></a>
  <img src="https://img.shields.io/badge/builds-macOS%20arm64%20%7C%20Linux%20.deb%20%7C%20AppImage-4493F8?style=flat-square" alt="Builds: macOS arm64 app, Linux .deb and AppImage" />
  <a href="OVERHEDGE.md"><img src="https://img.shields.io/badge/docs-OVERHEDGE.md-555?style=flat-square" alt="Fork documentation: OVERHEDGE.md" /></a>
</p>

This is official [Orca](https://github.com/stablyai/orca) plus our own features, re-applied onto each
upstream release we adopt. It is built for people who run many Claude chats at once: on several
Claude accounts, on their own computer and on Orca servers, with tasks in ClickUp.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/decisions.dark.webp" />
    <img src="docs/overhedge/shots/decisions.light.webp" alt="A Claude chat with two decision cards; the answers panel above the message box shows one of two answered and a Send answers button" width="860" />
  </picture>
</p>

## What the fork adds

| Area                                                | Features                                                                                                                                                                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Decisions](#decisions)                             | decision cards with quick answers · answers panel above the message box · one list for many decisions · cards and panel fold to one line · an alert with its own sound · chats that wait for you stand out in the sidebar |
| [Claude accounts](#claude-accounts)                 | an account for each chat · automatic switching rules · "Move this chat to" at a usage limit · move many chats at once · `/orca-account`, `/orca-migrate`, `orca account migrate` · `--account` at launch                  |
| [Chats that talk](#chats-that-talk-to-each-other)   | `@` any open chat · Send to chat · `orca chat send` by name, on any paired server · messages from a server to your computer · Claude peers across accounts · team orchestrators · external inbox                          |
| [Reading a long chat](#reading-a-long-chat)         | chats stop at your message · chats open where you left them · a glow when there is more below · message bookmarks · bigger header buttons and new ones                                                                    |
| [Claude Code in the chat](#claude-code-in-the-chat) | Remote Control with a QR code · `/status`, `/help`, `/memory`, `/hooks`, `/add-dir`, `/export` as panels · a clear answer for terminal-only commands                                                                      |
| [ClickUp and plugins](#clickup-and-plugins)         | a ClickUp tab with list, board and editing · send a task into a working chat · plugins open their own links · plugin projects on paired servers                                                                           |
| [Usage](#usage-across-computers-and-accounts)       | any period · all your computers together · usage of each Claude account                                                                                                                                                   |
| [Updates and servers](#updates-and-servers)         | one-click update · versions at the bottom of the window · updates of other tools · safer servers · links to files in a folder the message names                                                                           |

Pictures are real renders of the app with made-up data. They follow your GitHub theme.

## Decisions

An agent marks what it needs from you, and keeps working on the rest. Each question becomes a card
with a number and quick answers. Pick or type an answer, and send them all with your next message.
Orca teaches Claude chats to do this; you set up nothing.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/decision-cards.dark.webp" />
    <img src="docs/overhedge/shots/decision-cards.light.webp" alt="Answered decision cards folded to one line, one open card, and a folded "3 decisions" chip" width="503" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/decision-alerts.dark.webp" />
    <img src="docs/overhedge/shots/decision-alerts.light.webp" alt="Sidebar chats with open decisions, tinted and with a count badge" width="296" />
  </picture>
</p>

- **Numbered across the chat**, so an answer never lands on the wrong question. The arrow in the
  panel shows where a question was asked.
- **Answers wait their turn.** While the agent works they queue like any message and never interrupt it.
- **Three or more** open as one list with quick answers, from a single bar above the message box.
- **Fold anything.** An answered card folds by itself, and the panel folds to a small chip.
- **Your words.** Suggested answers are written as you would say them, and "Other…" lets you type
  your own right in the card.
- **Alerts.** One notification for each new decision, with its own sound if you like. With "Only
  decisions from chats", a chat that just finished a turn stays quiet.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/decision-list.dark.webp" />
    <img src="docs/overhedge/shots/decision-list.light.webp" alt="Seven decisions in one list with quick answers and a Send answers button" width="395" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/decision-settings.dark.webp" />
    <img src="docs/overhedge/shots/decision-settings.light.webp" alt="Settings for decision alerts: on or off, only decisions from chats, and the decision sound" width="404" />
  </picture>
</p>

## Claude accounts

Stock Orca has one Claude account for the whole computer or server. Here every chat can have its own.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/account-menu.dark.webp" />
    <img src="docs/overhedge/shots/account-menu.light.webp" alt="The account menu of a chat: accounts, follow host default, and switching rules" width="360" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/account-limit.dark.webp" />
    <img src="docs/overhedge/shots/account-limit.light.webp" alt="A chat that hit its usage limit, with a Move this chat to menu" width="420" />
  </picture>
</p>

- **Account button** in the chat's header: which account the chat uses, why, and how much of it is
  used. Pick another one and the chat moves at its next message: same tab, same history.
- **Switching rules.** Move a chat, or every chat, to a named or the next account when it hits a
  limit, reaches a usage level, or at a set time. Just ask in words ("switch this chat to work at
  18:00"), or use `orca account rule`. A chat stopped by a limit continues on the new account.
- **At a usage limit** the chat itself offers "Move this chat to".
- **Safe switches.** A move is refused when the target account lacks hooks the current one has, and
  Claude's timers are carried over.
- **Move many chats** with one dialog: right-click a workspace, "Move Claude chats to account…".

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/move-chats.dark.webp" />
    <img src="docs/overhedge/shots/move-chats.light.webp" alt="The Move Claude chats to account dialog with a preview of what happens to every chat" width="620" />
  </picture>
</p>

The same as chat commands:

```text
/orca-account                                    # which account this chat uses, and why
/orca-account team@example.com                   # pin it; "auto" removes the pin
/orca-migrate team@example.com --with-workers    # move a coordinator and all its workers
```

The `/` menu completes the account names. Workers use their coordinator's account. Workers move first and the coordinator last; each chat
switches after its current turn ends.

<details>
<summary><b>The same from the CLI</b> (<code>orca account migrate</code>)</summary>

```text
orca account migrate (--to <id|email> | --unpin)
                     (--chat <orca-session-id|terminal:<pane>>... | --with-workers <coordinator-id>... | --all-on <id|email>)
                     [--restart [--timeout <seconds>] [--yes]] [--dry-run] [--json]
```

```bash
orca account migrate --to team@example.com --with-workers 0f3c... --dry-run   # show the plan, change nothing
orca account migrate --to team@example.com --all-on personal@example.com      # everything on one account
orca account migrate --unpin --chat 0f3c...                                   # follow the global account again
```

- Accounts are named exactly: the account id or its full email.
- Terminal Claude tabs are pinned too. Without `--restart` the command prints the line to run in
  each tab after `/exit`. With `--restart` (headless servers only) Orca waits for the turn to end
  and uses upstream's restart-in-place: a new terminal in the same pane resumes the conversation on
  the new account. `--restart` with `--all-on` or `--with-workers` needs `--yes`.

</details>

<details>
<summary><b>Pin at launch</b> (<code>--account</code>)</summary>

The new Claude chat or terminal is pinned before it starts:

```bash
orca agent launch ... --account team@example.com
orca worktree create ... --agent claude --account team@example.com
orca orchestration worker-start ... --account team@example.com
```

This differs from upstream's `orca account select --agent claude --account ...`, which changes
the host-wide selection for every later launch.

</details>

## Chats that talk to each other

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/chat-mentions.dark.webp" />
    <img src="docs/overhedge/shots/chat-mentions.light.webp" alt="The @ menu listing open chats on this Mac and on a server" width="363" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/chat-chips.dark.webp" />
    <img src="docs/overhedge/shots/chat-chips.light.webp" alt="Sent messages that show mentioned chats as small chips" width="436" />
  </picture>
</p>

- **`@` any open chat**, on this computer or a paired server, by the name you gave it. The agent
  learns how to reach that chat; you see a chip, and a click opens it.
- **Send to chat**: a message, question or handoff from the chat you are in to any other. You see
  whether it was delivered, queued or refused, and which account each chat uses. Send limits keep
  two agents from writing to each other forever.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/send-to-chat.dark.webp" />
    <img src="docs/overhedge/shots/send-to-chat.light.webp" alt="The Send to chat dialog with a message, question or handoff to another chat" width="520" />
  </picture>
</p>

- **By name from the command line**, for you and your agents:

  ```bash
  orca chat list
  orca chat send --to "reviewer@my-server" --type question --body "Is the build green?"
  ```

- **From a server to your computer.** Once you allow a server, its chats can write to chats on your
  computer; mail waits up to 24 hours while the computer is off. Two servers that are not paired can
  talk through your computer after you allow it.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/server-relay.dark.webp" />
    <img src="docs/overhedge/shots/server-relay.light.webp" alt="A card asking to allow a message between two servers once, always, or never" width="620" />
  </picture>
</p>

- **Claude peers across accounts.** Claude Code finds other sessions only on the same account. Here
  every Claude chat and terminal on a computer sees and messages every other one. Only the list of
  sessions is shared, never a login.

```mermaid
flowchart LR
  subgraph A["Account A profile"]
    a1["login, .claude.json, settings<br/>(stay private)"]
  end
  subgraph B["Account B profile"]
    b1["login, .claude.json, settings<br/>(stay private)"]
  end
  S[("Shared sessions/ registry<br/>one record + peer key per running session")]
  A -- "sessions link" --> S
  B -- "sessions link" --> S
  S --> P["Every Claude chat and terminal on the host<br/>sees and messages every other one"]
```

- **Team orchestrators.** Teammates see how each other's main project chats are doing (current work,
  open decisions, what is scheduled) and can write to them. They cannot stop a chat, read it or
  change its account, and the chat asks its owner before it acts on anything that matters.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/team.dark.webp" />
    <img src="docs/overhedge/shots/team.light.webp" alt="The team panel: project chats with their state, and a conversation with one of them" width="820" />
  </picture>
</p>

- **External inbox.** A helper on your server can queue outside messages, such as Slack mentions,
  into one chat you chose (`orca chat enqueue-external`). Nothing is lost or delivered twice.

## Reading a long chat

- **Chats stop at your message.** Send, walk away, come back: your message is at the top with the
  reply under it. Prefer the old scrolling? Settings > Chat & voice > "Follow new messages".
- **Chats open where you left them.** Switch to another chat and back, and you are at the same line.
- **A glow behind the message box** shows there is more below. It stands still if your system asks
  for less motion.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/reading-glow.dark.webp" />
    <img src="docs/overhedge/shots/reading-glow.light.webp" alt="A chat with a soft coloured glow behind the message box and a down arrow" width="760" />
  </picture>
</p>

- **Message bookmarks.** Mark any message, name it if you like, and find it in the chat's list or in
  one list of all chats and servers (Cmd+J, "Message bookmarks...").

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/bookmarks.dark.webp" />
    <img src="docs/overhedge/shots/bookmarks.light.webp" alt="The list of bookmarks of one chat, opened over the chat" width="454" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/bookmarks-all.dark.webp" />
    <img src="docs/overhedge/shots/bookmarks-all.light.webp" alt="The sheet with bookmarks of every chat, with search" width="345" />
  </picture>
</p>

- **Header buttons** you can hit: larger, with space between them, and new ones for the account,
  Remote Control and Send to chat.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/header-buttons.dark.webp" />
    <img src="docs/overhedge/shots/header-buttons.light.webp" alt="The chat header buttons: hand off, terminal, split, account, Remote Control, Send to chat, settings" width="420" />
  </picture>
</p>

## Claude Code in the chat

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/remote-control.dark.webp" />
    <img src="docs/overhedge/shots/remote-control.light.webp" alt="The Remote Control popover with a switch, a link and a QR code" width="310" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/slash-menu.dark.webp" />
    <img src="docs/overhedge/shots/slash-menu.light.webp" alt="The slash menu with /help, /status and other Claude Code commands" width="489" />
  </picture>
</p>

- **Remote Control.** Click the phone icon or type `/rc`, scan the code, and go on from the Claude app
  or claude.ai. What you write there appears in the Orca chat with the reply, and Remote Control
  comes back if Claude restarts.

  ```text
  /rc                  # same as /rc on
  /rc on [name]        # or /rc <name>: name the session
  /rc off
  /rc status
  ```

- **Terminal commands as panels:** `/status`, `/help`, `/memory`, `/hooks`, `/add-dir` and `/export`.
- **Other terminal-only commands** tell you where to find the same thing in Orca, and nothing is sent
  to Claude.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/claude-status.dark.webp" />
    <img src="docs/overhedge/shots/claude-status.light.webp" alt="The Status panel" width="266" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/claude-memory.dark.webp" />
    <img src="docs/overhedge/shots/claude-memory.light.webp" alt="The Memory panel" width="266" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/claude-hooks.dark.webp" />
    <img src="docs/overhedge/shots/claude-hooks.light.webp" alt="The Hooks panel" width="266" />
  </picture>
</p>

## ClickUp and plugins

Our plugin [ClickUp Tasks](https://github.com/ferbiy/orca-clickup-tasks) (a fork of
[gthjnk/orca-clickup-tasks](https://github.com/gthjnk/orca-clickup-tasks), audited: see its
[SECURITY-AUDIT.md](https://github.com/ferbiy/orca-clickup-tasks/blob/overhedge/SECURITY-AUDIT.md))
brings ClickUp into Orca. On this fork it adds a **ClickUp** tab to the Tasks page, next to
GitHub, GitLab, Linear and Jira.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/task-board.dark.webp" />
    <img src="docs/overhedge/shots/task-board.light.webp" alt="The Tasks page with a board of tasks by status and an open task" width="860" />
  </picture>
</p>

- **Your tasks, from the Lists you choose.** Sign in with OAuth and pick the Spaces, Folders or
  Lists Orca may see; nothing else is fetched, shown or put into a prompt. Search and filter by
  List, assignee, status and closed.
- **Start ▾** creates a worktree and branch named after the task's custom id (`OVH-142-<slug>`), on
  this computer or a paired server, and starts your agent there with the task as its first prompt.
  By default the task moves to the List's in-progress status.
- **Status ▾** moves the task through the List's own statuses. **Open in browser** opens it in
  ClickUp.
- **List or Board.** Switch the tab to a Kanban board (remembered per tab): one column per status,
  in the List's order and ClickUp's colours, with cards showing the id, title, priority and
  assignees. Drag a card to another column to change its status; it moves at once and goes back if
  ClickUp refuses. With all chosen Lists, statuses of the same name share a column, as on
  ClickUp's own board. Each column has its own **Load more**.
- **Edit in place:** assignees, priority, due date, tags and comments, right in the task.
- **Send to chat ▾** hands the task to a chat that is already working. Save message templates with
  `{task_url}`, `{task_id}` and `{title}`, check the text, pick a chat, send. The chat you used is
  remembered for each template.
- **Task links open in the plugin.** Click a ClickUp link in a chat and pick the plugin, or make it
  the default for Cmd/Ctrl+click.
- Task text is untrusted: in every prompt it sits inside a random fence, marked as data, not
  instructions.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/task-detail.dark.webp" />
    <img src="docs/overhedge/shots/task-detail.light.webp" alt="A task with assignees, priority, due date, tags and comments" width="446" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/link-menu.dark.webp" />
    <img src="docs/overhedge/shots/link-menu.light.webp" alt="The link menu: system browser, Orca browser and two plugins" width="353" />
  </picture>
</p>

Any plugin can use the same extension points: a tab on the Tasks page, status colours, a board, task
editing, sending to chats, opening links, and projects on paired servers. The plugin cannot read
your messages; every send is in Orca's plugin audit log. On stock Orca the sidebar panel may still
work, but these points do not exist.

<details>
<summary><b>For plugin authors</b>: task sources and chat send</summary>

Two small extension points, only in this fork:

- **Task sources.** Declare worker commands `taskSource.<id>.list` (its title is the tab's title),
  and optionally `taskSource.<id>.get` and `taskSource.<id>.action`. The fork turns them into a tab
  on the Tasks page with a list, search, filters, a detail pane and action buttons or menus. Items,
  filters and details use the shapes of upstream PR
  [#26282](https://github.com/stablyai/orca/pull/26282), so moving to upstream's version later
  should be a small change. On stock Orca the same manifest is valid; the commands are just palette
  entries.
- **Chat send.** With the `chat:send` capability, `chat.list({ hostId? })` lists open native chats
  (on this computer and on paired servers) and `chat.send({ chatId, hostId, text })` sends plain
  text into one of them, as the person would type it (at most 4000 characters, never a `/`
  command). Guard with `orca.host.has('chat.send')`; stock Orca does not install a plugin that asks
  for `chat:send`.

The full contract: [OVERHEDGE.md](OVERHEDGE.md), "Plugin task sources" and "Plugin chat send".

</details>

## Usage across computers and accounts

Settings > Stats & usage, with a period you choose (or your own dates), one computer or **all my
computers**, and a row for each Claude account. The cost is what the API would charge, not your bill.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/usage.dark.webp" />
    <img src="docs/overhedge/shots/usage.light.webp" alt="The usage overview: period, totals, tokens per day, providers, computers and Claude accounts" width="860" />
  </picture>
</p>

## Updates and servers

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/self-update.dark.webp" />
    <img src="docs/overhedge/shots/self-update.light.webp" alt="The card of a new Overhedge build with what changed and an Update and restart button" width="257" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/tool-update.dark.webp" />
    <img src="docs/overhedge/shots/tool-update.light.webp" alt="The card of an update of another tool, with its steps and command" width="257" />
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/overhedge/shots/versions.dark.webp" />
    <img src="docs/overhedge/shots/versions.light.webp" alt="The list of versions and updates for this computer and two servers" width="285" />
  </picture>
</p>

- **One-click update.** The macOS app and the Linux AppImage check this fork's releases, show what
  changed, and update with **Update and restart**. The file is checked first, your data is backed up,
  and the previous build stays. Nothing installs without your click, unless you turn on installing
  on quit. Fork builds never take an official release by themselves.
- **Versions at the bottom of the window**, for this computer and every connected server.
- **Updates of other tools.** A tool on your computer or server can show its version, its update and
  the progress in Orca, and offer buttons while it runs, such as **Update now** and **Cancel** while
  it waits for busy chats ([how](docs/reference/update-notices.md)).
- **Safer servers.** A server never replaces itself with an official build, and its pairing link stays
  out of the system log.
- **File links that work.** When a message names a folder and then files in it, the links open those
  files.
- **One closed page cannot take the app down.**

## What you need

| You want                                                         | You need                                                                     |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Everything, on your own computer                                 | the fork's desktop app: macOS (Apple silicon) or Linux                       |
| The same for chats on a server                                   | the fork's desktop app, and the fork's `.deb` on the server                  |
| Only the chat commands (`/orca-account`, `/orca-migrate`, `/rc`) | the fork's `.deb` on the server; the official desktop or phone app is enough |
| ClickUp in Orca                                                  | the fork's desktop app and the ClickUp Tasks plugin                          |

Accounts for each chat need Claude accounts added in Orca (Settings, Claude, Add account). There is
no Windows or Intel Mac build. The macOS app is signed ad hoc, so each new build asks once for
keychain access to "Orca Safe Storage" (choose Always Allow).

**Get a build:** download it from the [latest release](https://github.com/ferbiy/orca-overhedge/releases/latest)
(server .deb, macOS zip, Linux AppImage, `SHA256SUMS`), then follow the
[install guides](docs/overhedge/install/README.md) ([українською](docs/overhedge/install/README.uk.md)):
[macOS](docs/overhedge/install/macos.md), [Linux desktop](docs/overhedge/install/linux-desktop.md),
[server](docs/overhedge/install/server.md) and the [ClickUp plugin](docs/overhedge/install/clickup-plugin.md),
each with checksum check, update and rollback. Updates come only from this fork's Releases page,
never from the official channel.

## How the fork stays current

A scheduled job notices each new upstream release, re-ports our changes onto it and runs the checks.
It stops and asks a person when upstream changed something we rely on, or shipped one of our
features itself. Every build passes the full checks and a person's approval, then appears on the
[Releases page](https://github.com/ferbiy/orca-overhedge/releases). The runbook:
`docs/overhedge/UPDATE-RUNBOOK.md` on branch `overhedge/ci`.

### Versions, branches and builds

| What                   | Name                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| Patched Orca (default) | branch `overhedge/main`                                                                  |
| Upstream base          | the upstream tag, e.g. `v1.4.323`; each port's head is kept as `overhedge-port/v1.4.323` |
| Releases               | tag `<upstream version>-overhedge.<n>`, e.g. `v1.4.323-overhedge.112`                    |
| CI workflows, tooling  | branch `overhedge/ci`                                                                    |
| Upstream mirror        | branch `main`, unchanged                                                                 |
| Build version          | `<upstream version>+overhedge.<n>.g<sha>`, e.g. `1.4.323+overhedge.112.g<sha>`           |
| Server build           | `orca-ide_<version>+overhedge.<n>.g<sha>_amd64.deb`                                      |
| macOS build            | `Orca-<version>_overhedge.<n>.g<sha>-mac-arm64.zip` (ad-hoc signed)                      |
| Former branches        | tags `archive/overhedge/<name>`, e.g. `archive/overhedge/patch-273`                      |

<details>
<summary><b>Build one yourself</b></summary>

Dispatch a workflow from `overhedge/ci` and point it at a commit of `overhedge/main` (use a full
40-character SHA):

```bash
# Linux server .deb
gh workflow run overhedge-server-deb.yml -R ferbiy/orca-overhedge --ref overhedge/ci -f ref=<sha>
# macOS app (ad-hoc signed, not notarized)
gh workflow run overhedge-mac-app.yml -R ferbiy/orca-overhedge --ref overhedge/ci -f ref=<sha> -f arch=arm64
```

</details>

Details, the overlap with upstream, rollout and how to re-apply the patch on a new release:
[OVERHEDGE.md](OVERHEDGE.md).

<br />

---

<p align="center"><sub><b>Upstream README below</b>, unchanged from <a href="https://github.com/stablyai/orca">stablyai/orca</a>.</sub></p>

<h1 align="center">
  <a href="https://orca.dev"><img src="resources/build/icon.png" alt="Orca" width="64" valign="middle" /></a> Orca
</h1>

<p align="center">
  <a href="https://github.com/stablyai/orca"><img src="https://img.shields.io/github/stars/stablyai/orca?style=flat&amp;label=%E2%98%85&amp;color=08C" alt="GitHub stars" /></a>
  <a href="https://github.com/stablyai/orca/releases"><img src="docs/assets/readme-downloads.svg" alt="Total downloads across all releases" /></a>
  <img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="License: MIT" />
  <a href="https://discord.gg/fzjDKHxv8Q"><img src="https://img.shields.io/badge/Discord-5865F2?logo=discord&logoColor=white" alt="Join the Orca Discord" /></a>
  <a href="https://x.com/orca_build"><img src="https://img.shields.io/badge/X-000000?logo=x&logoColor=white" alt="Follow Orca on X" /></a>
  <img src="https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-4493F8?style=flat-square" alt="Supported platforms: macOS, Windows, and Linux" />
</p>

<p align="center">
  <sub><a href="docs/readme/README.zh-CN.md">中文</a> · <a href="docs/readme/README.ja.md">日本語</a> · <a href="docs/readme/README.ko.md">한국어</a> · <a href="docs/readme/README.es.md">Español</a> · <a href="docs/readme/README.fr.md">Français</a> · <a href="docs/readme/README.pt.md">Português</a> · <a href="docs/readme/README.tr.md">Türkçe</a> · <a href="docs/readme/README.ru.md">Русский</a></sub>
</p>

<h2 align="center">Bots inside of your ADE</h2>

<p align="center">
  Open source. Bring your own everything: your Claude Code or Codex, your local or remote machines, your tools. Ask from Slack or your phone. When it needs you, it's one tab away.
</p>

<h3 align="center"><a href="https://orca.dev/download"><ins>Download Orca</ins></a> &nbsp;·&nbsp; <a href="https://orca.dev/bots"><ins>Explore bots →</ins></a></h3>

<p align="center">
  <img src="docs/assets/readme-hero.jpg" alt="Orca desktop app with a coordinator agent running worker agents in parallel workspaces, and the Orca mobile app in the corner" width="960" />
</p>

## Features

<table>
<tr>
<td width="50%" valign="middle">

### Orca Bots

Ask a bot in Slack, Linear, or GitHub to fix a bug, and come back to a tested pull request. It runs on your own Claude Code or Codex. Open its work in Orca to review it or step in.

[Overview](https://orca.dev/bots) · [Security](https://orca.dev/docs/bots/security) · [Docs →](https://orca.dev/docs/bots)

</td>
<td width="50%">
  <a href="https://orca.dev/bots"><picture><source srcset="docs/assets/readme-features/bots.webp" type="image/webp"><img src="docs/assets/readme-features/bots.poster.jpg" alt="A bot in Orca that fixed a checkout bug with two workers, linked the pull request, and is waiting on a question under Needs you"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Chat or Terminal

Run any agent in Chat UI or as the raw CLI, and move a conversation between the two without losing context.

[Docs →](https://orca.dev/docs/agents/native-chat)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/agents/native-chat"><picture><source srcset="docs/assets/readme-features/chat-or-terminal.webp" type="image/webp"><img src="docs/assets/readme-features/chat-or-terminal.poster.jpg" alt="The same agent conversation in Chat UI and in the terminal, side by side"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Orchestrate Agents

Hand a big task to one agent. It splits the work, starts worker agents in their own workspaces, and brings their results back to you.

[Docs →](https://orca.dev/docs/cli/orchestration)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/cli/orchestration"><picture><source srcset="docs/assets/readme-features/orchestration.webp" type="image/webp"><img src="docs/assets/readme-features/orchestration.poster.jpg" alt="A coordinator agent splitting a task between two worker agents and reporting their results"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Run Anywhere

Pair a Remote Orca Server, work on any SSH host, or give a worktree its own cloud VM. Your agents keep running when your laptop sleeps.

[Docs →](https://orca.dev/docs/ways-to-run)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/ways-to-run"><picture><source srcset="docs/assets/readme-features/remote.webp" type="image/webp"><img src="docs/assets/readme-features/remote.poster.jpg" alt="Choosing which machine a new worktree runs on, from this computer to an SSH host or a per-workspace environment"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Mobile App

Pair Orca with the mobile app to get pinged when an agent needs you, reply in chat, and keep work moving on any of your machines when you are away from your desk.

[iOS App Store](https://apps.apple.com/us/app/orca-ide/id6766130217) · [Google Play](https://play.google.com/store/apps/details?id=dev.orca.app) · [Android APK](https://orca.dev/download/android) · [Docs →](https://orca.dev/docs/mobile)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/mobile"><picture><source srcset="docs/assets/readme-features/mobile-companion.webp" type="image/webp"><img src="docs/assets/readme-features/mobile-companion.poster.jpg" alt="The Orca mobile app getting a notification that Claude needs input, opening the session, and replying so the agent opens the PR"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Review AI Output

Review diffs, leave notes on exact changed lines, and send focused feedback back to an agent.

[Docs →](https://orca.dev/docs/review/annotate-ai-diff)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/review/annotate-ai-diff"><picture><source srcset="docs/assets/readme-features/annotate-ai-diffs.webp" type="image/webp"><img src="docs/assets/readme-features/annotate-ai-diffs.poster.jpg" alt="A note on a changed diff line sent back to the agent"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Git Integration

Draft commit messages and pull requests from the diff, then send failing checks or PR review comments back to an agent to fix.

[Docs →](https://orca.dev/docs/review/commit-push)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/review/commit-push"><picture><source srcset="docs/assets/readme-features/git-integration.webp" type="image/webp"><img src="docs/assets/readme-features/git-integration.poster.jpg" alt="Drafting a commit and pull request, then sending a review comment back to the agent"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Parallel Worktrees

Quickly split tasks into isolated environments, so multiple agents can work side by side without interfering with each other.

[Docs →](https://orca.dev/docs/model/worktrees)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/model/worktrees"><picture><source srcset="docs/assets/readme-features/parallel-worktrees.webp" type="image/webp"><img src="docs/assets/readme-features/parallel-worktrees.poster.jpg" alt="Creating a new worktree with its own agent next to other running worktrees"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Design Mode

Click any element in Orca's browser to copy its HTML, styles, and selector, then paste it into your agent's chat.

[Docs →](https://orca.dev/docs/browser/design-mode)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/browser/design-mode"><picture><source srcset="docs/assets/readme-features/design-mode.webp" type="image/webp"><img src="docs/assets/readme-features/design-mode.poster.jpg" alt="Picking a button in Orca's browser and sending it to the agent's chat"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### GitHub, Linear &amp; Jira, Native

See your GitHub, Linear and Jira tasks in one place, and start a workspace for each when you're ready to build.

[Linear docs →](https://orca.dev/docs/review/linear) · [Jira docs →](https://orca.dev/docs/review/jira)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/review/linear"><picture><source srcset="docs/assets/readme-features/github-linear-tasks.webp" type="image/webp"><img src="docs/assets/readme-features/github-linear-tasks.poster.jpg" alt="GitHub and Linear issues in Orca, with a workspace started from a Linear issue"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Orca CLI

Anything you can do in Orca, your agents can do too: create worktrees, start workers, drive the browser and desktop apps, and schedule automations, all from the command line.

[Docs →](https://orca.dev/docs/cli/overview)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/cli/overview"><picture><source srcset="docs/assets/readme-features/orca-cli.webp" type="image/webp"><img src="docs/assets/readme-features/orca-cli.poster.jpg" alt="An agent running orca worktree create to start a worker in a new worktree"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Plugins

Themes, editors, languages, and panels from the community, installed in a click.

[Browse plugins →](https://orca.dev/plugins)

</td>
<td width="50%">
  <a href="https://orca.dev/plugins"><picture><source srcset="docs/assets/readme-features/plugins.webp" type="image/webp"><img src="docs/assets/readme-features/plugins.poster.jpg" alt="Installing the Orca Midnight theme from the plugin catalog"" /></picture></a>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Split Anything

Put agents, terminals, browsers, and diffs side by side in split panes shaped to the task.

[Docs →](https://orca.dev/docs/model/tabs-panes-splits)

</td>
<td width="50%">
  <a href="https://orca.dev/docs/model/tabs-panes-splits"><picture><source srcset="docs/assets/readme-features/split-anything.webp" type="image/webp"><img src="docs/assets/readme-features/split-anything.poster.jpg" alt="Dragging tabs into split panes with an agent, browser, terminal, and diff"" /></picture></a>
</td>
</tr>
</table>

**Also in the box:**

- **[Bot Schedules &amp; Triggers](https://orca.dev/docs/bots#put-it-on-a-schedule)**: run a bot every weekday at 9, or when a pull request opens, a check fails, or a webhook fires.
- **[Bot Memory in Markdown](https://orca.dev/docs/bots/security#what-you-can-review)**: a bot's soul and memory are plain Markdown files (`SOUL.md`, `MEMORY.md`) you can read and edit.
- **[Drag Files to Agents](https://orca.dev/docs/editing/file-explorer)**: drag files from the explorer, or images from your desktop, straight into an agent's prompt.
- **[Jump Anywhere](https://orca.dev/docs/model/quick-open)**: one shortcut jumps to any workspace or tab across every repo and host.
- **[Rich Previews](https://orca.dev/docs/editing/viewers)**: open images, PDFs, and Markdown right in the workspace, next to the agent that made them.
- **[Mobile Emulator](https://orca.dev/docs/cli/overview#mobile-emulator)**: run an iOS Simulator or Android emulator beside your agent, and let it tap, type, and check its own work.
- **[Dictation](https://orca.dev/docs/settings#voice)**: press a shortcut and talk. Orca types what you say into the agent's prompt or terminal.
- **[Usage &amp; Accounts](https://orca.dev/docs/agents/usage-tracking)**: see how much of your agent limits you've used and when they reset, and switch accounts without logging out.
- **[Automations](https://orca.dev/docs/cli/automations)**: schedule prompts to run on any repo: nightly dependency bumps, weekly triage, flaky-test sweeps.
- **[Computer Use](https://orca.dev/docs/cli/computer-use)**: when there's no CLI or API, agents can see and drive desktop apps and external browsers.
- **And many, many more**: we ship daily, so this list is perpetually behind. The [changelog](https://github.com/stablyai/orca/releases) is the real feature list.

---

## Supported Agents

Works with **any CLI agent** — if it runs in a terminal, it runs in Orca.

<p>
  <a href="https://docs.anthropic.com/claude/docs/claude-code"><kbd><img src="docs/assets/claude-logo.svg" alt="Claude Code logo" width="16" valign="middle" /> Claude Code</kbd></a> &nbsp;
  <a href="https://github.com/openai/codex"><kbd><img src="https://www.google.com/s2/favicons?domain=openai.com&sz=64" alt="Codex logo" width="16" valign="middle" /> Codex</kbd></a> &nbsp;
  <a href="https://x.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=x.ai&sz=64" alt="Grok logo" width="16" valign="middle" /> Grok</kbd></a> &nbsp;
  <a href="https://cursor.com/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=cursor.com&sz=64" alt="Cursor logo" width="16" valign="middle" /> Cursor</kbd></a> &nbsp;
  <a href="https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli"><kbd><img src="https://www.google.com/s2/favicons?domain=github.com&sz=64" alt="GitHub Copilot logo" width="16" valign="middle" /> GitHub Copilot</kbd></a> &nbsp;
  <a href="https://dev.meta.ai/docs/muse-code"><kbd><img src="src/shared/agent-icons/muse.png" alt="Muse logo" width="16" valign="middle" /> Muse</kbd></a> &nbsp;
  <a href="https://deepseek-harness.github.io/deepseek-harness/"><kbd><img src="src/shared/agent-icons/dsh.png" alt="DeepSeek Harness logo" width="16" valign="middle" /> DeepSeek Harness</kbd></a> &nbsp;
  <a href="https://zcode.z.ai/en/docs"><kbd><img src="src/shared/agent-icons/zcode.png" alt="ZCode logo" width="16" valign="middle" /> ZCode</kbd></a> &nbsp;
  <a href="https://opencode.ai/docs/cli/"><kbd><img src="https://www.google.com/s2/favicons?domain=opencode.ai&sz=64" alt="OpenCode logo" width="16" valign="middle" /> OpenCode</kbd></a> &nbsp;
  <a href="https://mimo.xiaomi.com/coder"><kbd><img src="https://www.google.com/s2/favicons?domain=mimo.xiaomi.com&sz=64" alt="MiMo Code logo" width="16" valign="middle" /> MiMo Code</kbd></a> &nbsp;
  <a href="https://agent.minimax.io/download"><kbd><img src="src/shared/agent-icons/minimax-code.png" alt="MiniMax Code logo" width="16" valign="middle" /> MiniMax Code</kbd></a> &nbsp;
  <a href="https://ampcode.com/manual#install"><kbd><img src="https://www.google.com/s2/favicons?domain=ampcode.com&sz=64" alt="Amp logo" width="16" valign="middle" /> Amp</kbd></a> &nbsp;
  <a href="https://openclaude.gitlawb.com/"><kbd><img src="resources/openclaude-logo.png" alt="OpenClaude logo" width="16" valign="middle" /> OpenClaude</kbd></a> &nbsp;
  <a href="https://antigravity.google/docs/getting-started?tab=cli"><kbd><img src="https://www.google.com/s2/favicons?domain=antigravity.google&sz=64" alt="Antigravity logo" width="16" valign="middle" /> Antigravity</kbd></a> &nbsp;
  <a href="https://pi.dev"><kbd><img src="https://pi.dev/favicon.svg" alt="Pi logo" width="16" valign="middle" /> Pi</kbd></a> &nbsp;
  <a href="https://omp.sh"><kbd><img src="https://omp.sh/favicon.svg" alt="oh-my-pi logo" width="16" valign="middle" /> oh-my-pi</kbd></a> &nbsp;
  <a href="https://hermes-agent.nousresearch.com/docs/"><kbd><img src="https://www.google.com/s2/favicons?domain=nousresearch.com&sz=64" alt="Hermes Agent logo" width="16" valign="middle" /> Hermes Agent</kbd></a> &nbsp;
  <a href="https://devin.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=devin.ai&sz=64" alt="Devin logo" width="16" valign="middle" /> Devin</kbd></a> &nbsp;
  <a href="https://goose-docs.ai/docs/quickstart/"><kbd><img src="https://www.google.com/s2/favicons?domain=goose-docs.ai&sz=64" alt="Goose logo" width="16" valign="middle" /> Goose</kbd></a> &nbsp;
  <a href="https://docs.augmentcode.com/cli/overview"><kbd><img src="https://www.google.com/s2/favicons?domain=augmentcode.com&sz=64" alt="Auggie logo" width="16" valign="middle" /> Auggie</kbd></a> &nbsp;
  <a href="https://github.com/autohandai/code-cli"><kbd><img src="https://www.google.com/s2/favicons?domain=autohand.ai&sz=64" alt="Autohand Code logo" width="16" valign="middle" /> Autohand Code</kbd></a> &nbsp;
  <a href="https://github.com/charmbracelet/crush"><kbd><img src="https://www.google.com/s2/favicons?domain=charm.sh&sz=64" alt="Charm logo" width="16" valign="middle" /> Charm</kbd></a> &nbsp;
  <a href="https://docs.cline.bot/cline-cli/overview"><kbd><img src="https://www.google.com/s2/favicons?domain=cline.bot&sz=64" alt="Cline logo" width="16" valign="middle" /> Cline</kbd></a> &nbsp;
  <a href="https://www.codebuddy.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=codebuddy.ai&sz=64" alt="CodeBuddy logo" width="16" valign="middle" /> CodeBuddy</kbd></a> &nbsp;
  <a href="https://www.codebuff.com/docs/help/quick-start"><kbd><img src="https://www.google.com/s2/favicons?domain=codebuff.com&sz=64" alt="Codebuff logo" width="16" valign="middle" /> Codebuff</kbd></a> &nbsp;
  <a href="https://freebuff.com"><kbd><img src="src/shared/agent-icons/freebuff.png" alt="Freebuff logo" width="16" valign="middle" /> Freebuff</kbd></a> &nbsp;
  <a href="https://commandcode.ai/docs/quickstart"><kbd><img src="https://www.google.com/s2/favicons?domain=commandcode.ai&sz=64" alt="Command Code logo" width="16" valign="middle" /> Command Code</kbd></a> &nbsp;
  <a href="https://docs.continue.dev/cli/quickstart"><kbd><img src="https://www.google.com/s2/favicons?domain=continue.dev&sz=64" alt="Continue logo" width="16" valign="middle" /> Continue</kbd></a> &nbsp;
  <a href="https://docs.factory.ai/cli/getting-started/quickstart"><kbd><img src="docs/assets/droid-logo.svg" alt="Droid logo" width="16" valign="middle" /> Droid</kbd></a> &nbsp;
  <a href="https://kilo.ai/docs/cli"><kbd><img src="https://raw.githubusercontent.com/Kilo-Org/kilocode/main/packages/kilo-vscode/assets/icons/kilo-light.svg" alt="Kilocode logo" width="16" valign="middle" /> Kilocode</kbd></a> &nbsp;
  <a href="https://www.kimi.com/code/docs/en/kimi-code-cli/getting-started.html"><kbd><img src="https://www.google.com/s2/favicons?domain=moonshot.cn&sz=64" alt="Kimi logo" width="16" valign="middle" /> Kimi</kbd></a> &nbsp;
  <a href="https://kiro.dev/docs/cli/"><kbd><img src="https://www.google.com/s2/favicons?domain=kiro.dev&sz=64" alt="Kiro logo" width="16" valign="middle" /> Kiro</kbd></a> &nbsp;
  <a href="https://github.com/mistralai/mistral-vibe"><kbd><img src="https://www.google.com/s2/favicons?domain=mistral.ai&sz=64" alt="Mistral Vibe logo" width="16" valign="middle" /> Mistral Vibe</kbd></a> &nbsp;
  <a href="https://docs.qoder.com/cli/overview"><kbd><img src="src/shared/agent-icons/qoder.png" alt="Qoder logo" width="16" valign="middle" /> Qoder</kbd></a> &nbsp;
  <a href="https://github.com/QwenLM/qwen-code"><kbd><img src="https://www.google.com/s2/favicons?domain=qwenlm.github.io&sz=64" alt="Qwen Code logo" width="16" valign="middle" /> Qwen Code</kbd></a> &nbsp;
  <a href="https://support.atlassian.com/rovo/docs/install-and-run-rovo-dev-cli-on-your-device/"><kbd><img src="https://www.google.com/s2/favicons?domain=atlassian.com&sz=64" alt="Rovo Dev logo" width="16" valign="middle" /> Rovo Dev</kbd></a> &nbsp;
  <a href="https://github.com/PrimeIntellect-ai/prime-agent"><kbd><img src="src/shared/agent-icons/prime-agent.png" alt="Prime Agent logo" width="16" valign="middle" /> Prime Agent</kbd></a> &nbsp;
  <a href="https://github.com/AntigmaLabs/ante-preview"><kbd><img src="src/shared/agent-icons/ante.png" alt="Ante logo" width="16" valign="middle" /> Ante</kbd></a> &nbsp;
  <a href="https://aider.chat/docs/"><kbd><img src="https://www.google.com/s2/favicons?domain=aider.chat&sz=64" alt="Aider logo" width="16" valign="middle" /> Aider</kbd></a> &nbsp;
  <a href="https://github.com/esengine/DeepSeek-Reasonix"><kbd><img src="src/shared/agent-icons/reasonix.png" alt="Reasonix logo" width="16" valign="middle" /> Reasonix</kbd></a> &nbsp;
  <a href="https://github.com/openclaw/openclaw"><kbd><img src="src/shared/agent-icons/openclaw.png" alt="OpenClaw logo" width="16" valign="middle" /> OpenClaw</kbd></a> &nbsp;
  <a href="https://docs.trae.cn/cli_get-started-with-trae-cli"><kbd><img src="src/shared/agent-icons/trae.png" alt="Trae logo" width="16" valign="middle" /> Trae</kbd></a> &nbsp;
  <kbd>+ any CLI agent</kbd>
</p>

---

## Install

### Desktop — macOS, Windows, Linux

- **[Download from orca.dev](https://orca.dev/download)**
- Or grab a build directly: [macOS Apple Silicon](https://github.com/stablyai/orca/releases/latest/download/orca-macos-arm64.dmg) · [macOS Intel](https://github.com/stablyai/orca/releases/latest/download/orca-macos-x64.dmg) · [Windows (.exe)](https://github.com/stablyai/orca/releases/latest/download/orca-windows-setup.exe) · [Linux AppImage](https://github.com/stablyai/orca/releases/latest/download/orca-linux.AppImage) · [All builds](https://github.com/stablyai/orca/releases/latest)

_Or via a package manager:_

```bash
# macOS (Homebrew)
# Always use the full name; bare `orca` is an unrelated Plotly cask.
brew install --cask stablyai/orca/orca
# Upgrade an existing install
brew upgrade --cask stablyai/orca/orca
# Release candidates (conflicts with the stable cask; uninstall it first)
brew install --cask stablyai/orca/orca@rc

# Arch Linux (AUR) — or stably-orca-git to build from source
yay -S stably-orca-bin
```

### Mobile App — iOS, Android

Pair with your desktop app to monitor and steer your agents from your phone.

- **iOS:** [Download on the App Store](https://apps.apple.com/us/app/orca-ide/id6766130217)
- **Android:** [Google Play](https://play.google.com/store/apps/details?id=dev.orca.app) · [Download APK](https://orca.dev/download/android) · [Install guide](https://orca.dev/docs/android-apk)

---

## Community &amp; Support

- **Discord:** Join the community on **[Discord](https://discord.gg/fzjDKHxv8Q)**.
- **Twitter / X:** Follow **[@orca_build](https://x.com/orca_build)** for updates and announcements.
- **WeChat:** [Join the Orca community on WeChat](https://orca.dev/wechat). If the group is full, check back in 24 hours.
- **Feedback &amp; Ideas:** We ship fast. Missing something? [Request a new feature](https://github.com/stablyai/orca/issues).
- **Privacy:** See the [privacy &amp; telemetry docs](https://orca.dev/docs/telemetry) for what anonymous usage data Orca collects and how to opt out.
- **Show Support:** [Star](https://github.com/stablyai/orca) this repo to follow along with our daily ships.

---

## Developing

Want to contribute or run locally? See our [CONTRIBUTING.md](.github/CONTRIBUTING.md) guide, and [ARCHITECTURE.md](docs/ARCHITECTURE.md) for a map of the code.

<a href="https://github.com/stablyai/orca/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=stablyai/orca&max=500&columns=30" alt="Orca contributors" />
</a>

<p align="center">
  <img src="docs/assets/star-history.png" alt="GitHub star history chart for stablyai/orca" width="880" />
</p>

## Signed Builds

Windows code signing sponsored/provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## License

Orca is free and open source under the [MIT License](LICENSE).
