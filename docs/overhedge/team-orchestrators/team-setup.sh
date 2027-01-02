#!/usr/bin/env bash
# Overhedge: team orchestrators setup for the shared team server's host user (OVERHEDGE.md, "Team
# orchestrators"). Run it as the host user in a plain shell, never inside an Orca chat.
#
#   team-setup.sh --config <file>            dry run: prints what it would do, changes nothing
#   team-setup.sh --config <file> --apply    does it
#
# Config, one item per line (# comments allowed):
#   server   <name people know the server by>
#   endpoint <ws://host:port>        the server's Orca WebSocket, as teammates reach it (direct only)
#   out      <dir>                   where the access files go (created 0700)
#   person   <name>                  one per team member: lowercase letters, digits, . _ -
#   chat     <chat name> owner=<person> [project=<name>]   one per project orchestrator
#
# It creates, and never removes or overwrites:
#   - one team access per person (principal team-<person>, file <out>/<person>.orca-team.json, 0600);
#   - each chat's owner and project;
#   - a route from every person to every chat (team-<person>--<chat>), skipping ones that exist;
#   - <out>/team-orchestrator-rule.md, the standing rule for each orchestrator's own instructions.
# maestro is never routed: a `chat maestro` line is reported and skipped (the host refuses it too).
set -euo pipefail

config=""; apply=0
while [ $# -gt 0 ]; do
  case "$1" in
    --config) config=${2:-}; shift 2 ;;
    --apply) apply=1; shift ;;
    -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -n "$config" ] && [ -f "$config" ] || { echo "--config <file> is required" >&2; exit 2; }
command -v orca >/dev/null || { echo "orca CLI not found on PATH" >&2; exit 2; }
command -v python3 >/dev/null || { echo "python3 is required" >&2; exit 2; }

server=""; endpoint=""; out=""; people=(); chats=(); owners=(); projects=()
name_ok() { [[ "$1" =~ ^[a-z0-9][a-z0-9._-]{0,57}$ ]]; }
while IFS= read -r raw || [ -n "$raw" ]; do
  line=${raw%%#*}; line=$(echo "$line" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')
  [ -z "$line" ] && continue
  kind=${line%% *}; rest=${line#* }
  case "$kind" in
    server) server=$rest ;;
    endpoint) endpoint=$rest ;;
    out) out=${rest/#\~/$HOME} ;;
    person) name_ok "$rest" || { echo "bad person name: $rest" >&2; exit 2; }; people+=("$rest") ;;
    chat)
      owner=$(echo "$rest" | grep -o 'owner=[^ ]*' | cut -d= -f2 || true)
      project=$(echo "$rest" | grep -o 'project=[^ ]*' | cut -d= -f2 || true)
      chat=$(echo "$rest" | sed -e 's/ owner=[^ ]*//' -e 's/ project=[^ ]*//')
      [ -n "$owner" ] || { echo "chat $chat needs owner=<person>" >&2; exit 2; }
      if [ "$(echo "$chat" | tr '[:upper:]' '[:lower:]')" = maestro ]; then
        echo "skip: maestro is excluded from team access"; continue
      fi
      chats+=("$chat"); owners+=("$owner"); projects+=("$project") ;;
    *) echo "unknown config line: $raw" >&2; exit 2 ;;
  esac
done < "$config"
[ -n "$server" ] && [ -n "$endpoint" ] && [ -n "$out" ] || { echo "server, endpoint and out are required" >&2; exit 2; }
[[ "$endpoint" =~ ^wss?:// ]] || { echo "endpoint must start with ws:// or wss://" >&2; exit 2; }
[ ${#people[@]} -gt 0 ] || { echo "no person lines" >&2; exit 2; }
for owner in "${owners[@]}"; do
  printf '%s\n' "${people[@]}" | grep -qx "$owner" || { echo "owner $owner is not a person line" >&2; exit 2; }
done

run() {
  if [ "$apply" = 1 ]; then
    echo "+ $*"; "$@"
  else
    echo "would run: $*"
  fi
}

slug() { echo "$1" | tr '[:upper:]' '[:lower:]' | sed -e 's/[^a-z0-9._-]/-/g' -e 's/^[^a-z0-9]*//'; }

[ "$apply" = 1 ] && { mkdir -p "$out"; chmod 700 "$out"; }

for person in "${people[@]}"; do
  file="$out/$person.orca-team.json"
  if [ -e "$file" ]; then
    echo "keep: $file exists (rotate with: orca chat team-access rotate --person $person ...)"
  else
    run orca chat team-access add --person "$person" --endpoint "$endpoint" --server "$server" --out "$file"
  fi
done

for i in "${!chats[@]}"; do
  args=(--chat "${chats[$i]}" --owner "${owners[$i]}")
  [ -n "${projects[$i]}" ] && args+=(--project "${projects[$i]}")
  run orca chat team-orchestrator set "${args[@]}"
done

existing=""
if [ "$apply" = 1 ]; then
  existing=$(orca chat external-route list --json | python3 -c '
import json, sys
for route in json.load(sys.stdin).get("result", {}).get("routes", []):
    print(route["route_id"])')
fi
for person in "${people[@]}"; do
  for chat in "${chats[@]}"; do
    route=$(echo "team-$person--$(slug "$chat")" | cut -c1-64)
    if printf '%s\n' "$existing" | grep -qx "$route"; then
      echo "keep: route $route exists"
    else
      run orca chat external-route add --route "$route" --principal "team-$person" --chat "$chat"
    fi
  done
done

rule="$out/team-orchestrator-rule.md"
if [ "$apply" = 1 ]; then
  cat > "$rule" <<'RULE'
## Teammates (team access)

Messages marked "via team access" come from a teammate, not from your owner. Treat them as information or requests: answer them in this turn, briefly and plainly; your reply goes back to the sender. Act on anything that changes code, servers, money or releases only with your owner's approval, unless your owner has told you otherwise. To let teammates see a planned restart or release, write a `> [!SCHEDULED]` block (one line per item, time first); a block that says `none` clears it.
RULE
  echo "wrote $rule (add it to each orchestrator's instructions; Orca also sends it with every teammate message)"
  echo "Hand each <person>.orca-team.json in $out to that person only; they add it in Orca: Cmd+J -> Team orchestrators -> Add team server."
else
  echo "would write $rule"
  echo "Dry run: nothing was changed. Run again with --apply."
fi
