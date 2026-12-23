# Update notices from other tools

A tool installed on an Orca host can tell the person that a new version exists. The tool writes a
small JSON file. Orca shows the version at the bottom of the window, opens a card for an important
release, and runs the tool's own update command when the person clicks **Update**.

Orca never downloads anything for the tool, never compares versions and never runs the command by
itself. The examples use a made-up tool, Acme Tools, with the id `acme-tools`.

## Find the folder

```sh
dir="$(orca update-notices path)"
```

- The Orca server package names its CLI `orca-ide`: use `orca-ide update-notices path` there.
- The command prints one path and creates the folder (mode 0700). Orca does not have to be running.
- Ask for the path every time. Do not store it or build it yourself: it is
  `<Orca data folder>/update-notices`, and the data folder differs by system and install.
- Everything is per user: the folder, the notice and the command. Write the files as the user who
  runs Orca on that host.
- `--json` prints `{"ok": true, "result": {"path": "..."}}`.

## The notice: `<id>.json`

```json
{
  "schema": 1,
  "id": "acme-tools",
  "name": "Acme Tools",
  "installed": "2026-12-20.1",
  "available": "2026-12-24.2",
  "updateAvailable": true,
  "important": false,
  "notes": "- **Faster sync** for large folders.",
  "releaseUrl": "https://acme.example/releases/2026-12-24.2",
  "command": ["/opt/acme/bin/acme", "update", "--to", "2026-12-24.2"],
  "manualSteps": ["Quit every Acme window and open it again."]
}
```

| Field                    | Required | Meaning                                                                                                   |
| ------------------------ | -------- | --------------------------------------------------------------------------------------------------------- |
| `schema`                 | yes      | `1`.                                                                                                      |
| `id`                     | yes      | `a-z`, `0-9`, `-`, `_`, up to 64 characters, starting with a letter or a digit. Must equal the file name. |
| `name`                   | yes      | Shown to the person. Up to 80 characters.                                                                 |
| `installed`, `available` | yes      | Free text of up to 80 characters, such as `2.4.0` or a date with a counter. Orca only shows them.         |
| `updateAvailable`        | yes      | Your tool decides. `false` still shows the installed version.                                             |
| `important`              | yes      | `true` opens the card by itself, once per `available` version. `false` only lights the dot.               |
| `notes`                  | yes      | Short markdown, up to 16 KB; may be empty. Links show as plain text.                                      |
| `releaseUrl`             | no       | `https` only.                                                                                             |
| `command`                | no       | A list: the program, then its arguments. Not a shell string. Without it the card has no Update button.    |
| `manualSteps`            | no       | Up to 20 lines of plain text that the person must do after the install. Shown before the update too.      |

Give the program as an absolute path: Orca's `PATH` may differ from yours. Need a shell? Write the
list for one: `["/bin/sh", "-c", "..."]`. Orca shows the exact command on the card before it runs.

Control characters, line breaks and invisible text-direction characters are refused in every field
except `notes`. The file may be up to 64 KB. Unknown fields are ignored.

Keep the file while the tool is installed, and delete it when the tool is removed.

## The update

Orca runs the command in a terminal on the same host, as the same user, only after a click. The
person sees a progress bar; **Show details** opens the terminal, so the command may ask questions
there. When it fails, the terminal opens by itself.

**The exit code decides.** 0 is success, anything else is a failure, whatever the progress file says.
A command whose terminal is closed or killed leaves no exit code and counts as failed.

Rewrite `<id>.json` before you exit, with the new `installed` version and `updateAvailable: false`.

## Progress: `<id>.progress.json`

Optional. Without it the card says "Working...".

```json
{
  "step": 3,
  "steps": 8,
  "label": "Installing packages",
  "state": "running",
  "updatedAt": "2026-12-24T12:00:00Z"
}
```

| Field           | Meaning                                                                              |
| --------------- | ------------------------------------------------------------------------------------ |
| `step`, `steps` | Whole numbers; `steps` is at least 1.                                                |
| `label`         | What happens now. Plain text, up to 200 characters.                                  |
| `state`         | `running`, `done`, `failed` or `action-required`.                                    |
| `updatedAt`     | ISO 8601 time with a time zone. Orca ignores a file older than the start of the run. |
| `manualSteps`   | Optional, as in the notice. When both files have it, this one wins.                  |

`action-required` means: installed, but a person must do something. With exit code 0 the card then
says "Installed, now do these steps" and lists `manualSteps`. Orca keeps its own copy of the steps, so
they stay after a reconnect or an Orca restart, until the person dismisses them. Write this state
before you exit.

## Rules for the files

Orca ignores a file, and logs the reason once, unless all of these hold:

- It is a regular file: no symbolic links.
- It belongs to the user who runs Orca.
- Neither its group nor others can write it, and the same goes for the folder. Many Linux systems
  create group-writable files by default (umask 002), so set `umask 077` first.
- It is valid JSON in the format above.

Write a temporary file in the same folder and rename it, so Orca never reads half a file. Its name
must not end in `.json`.

## When the update restarts Orca

The command runs in Orca's terminal host, which is separate from the Orca server. The exit code is
written to a file by the terminal itself, so a closed window, a lost connection or an Orca server
restart does not lose the result. The card shows it when Orca is back.

A computer restart, or a restart that also ends Orca's terminals, kills the command: the update then
shows as failed. If your update must do that, make it the very last step and start it detached, after
the command has exited.

## Who may start an update

Only a person, from an Orca window of that host or a desktop window paired with it. There is no CLI
command for it, and the runtime refuses the request from the CLI, plugins, phones and browsers.

This is not a sandbox. An agent on the host runs as the same user, so it could run the tool's command
directly or edit the notice. If your command needs protection from agents, protect it in the tool.

## Example

```sh
#!/bin/sh
# acme-notice.sh check            writes the notice
# acme-notice.sh update VERSION   the command Orca runs
set -eu
umask 077

dir="$("${ORCA_CLI:-orca}" update-notices path)"
self="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
version_file="$HOME/.acme-version"
installed="$(cat "$version_file" 2>/dev/null || echo 2026-12-20.1)"
latest=2026-12-24.2 # a real tool asks its own server

put() { # name, content on stdin
  cat > "$dir/.$1.tmp"
  mv -f "$dir/.$1.tmp" "$dir/$1"
}

notice() { # installed version, true or false
  put acme-tools.json <<EOF
{"schema": 1, "id": "acme-tools", "name": "Acme Tools",
 "installed": "$1", "available": "$latest",
 "updateAvailable": $2, "important": false,
 "notes": "- **Faster sync** for large folders.",
 "command": ["/bin/sh", "$self", "update", "$latest"]}
EOF
}

progress() { # step, label, state, more fields
  put acme-tools.progress.json <<EOF
{"step": $1, "steps": 3, "label": "$2", "state": "$3",
 "updatedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"${4:-}}
EOF
}

case "${1:-check}" in
  check)
    if [ "$installed" = "$latest" ]; then notice "$installed" false; else notice "$installed" true; fi
    ;;
  update)
    progress 1 "Downloading" running
    sleep 2
    progress 2 "Installing" running
    sleep 2
    echo "$2" > "$version_file"
    notice "$2" false
    progress 3 "Installed" action-required \
      ', "manualSteps": ["Quit every Acme window and open it again."]'
    ;;
esac
```
