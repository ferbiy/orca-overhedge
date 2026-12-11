#!/usr/bin/env bash
# External inbox smoke test, for the owner to run on orca-ide AFTER deploying a build with the
# inbox (Overhedge 62+). Run it as the host user from a plain ssh shell, not inside an Orca chat
# (the inbox refuses calls from agent sessions).
#
#   ~/overhedge-build/scripts/external-inbox-smoke.sh --worktree <selector> [--agent claude|codex]
#
# --worktree names a dedicated throwaway workspace to open the chat in (as `orca agent launch
# --worktree` takes it, e.g. path:/home/ubuntu/ei-smoke). Never point it at a real project: each
# run leaves its chat there (see below).
#
# What it does, touching nothing but what it creates, through orca-ide CLI commands only:
#   1. launches a NEW native chat, names it ei-smoke-<random>, and records its session id;
#   2. adds a principal ei-smoke-<random> with a key file in a temp dir, and a route to that chat;
#   3. enqueues 3 synthetic records (request A: 1, 2; request B: 2 again, 3), so record 2 is a
#      replay that must come back as `duplicate` with the same record id;
#   4. polls external-status until every record is turn_finished, and checks that submitted (or
#      turn_started) was seen first and that the 3 records are 3 distinct records, each in one batch;
#   5. always (trap): removes the route and deletes the temp dir with the key.
# The chat itself stays: Orca deletes chats only for a person in its window or on a phone (a CLI
# call is refused with "Only the owner deletes chats"), and there is no CLI to close a chat. So use
# a throwaway workspace kept hidden (`orca-ide repo hide --repo path:<dir>`); the script prints the
# chat's name and id at the end. The principal stays registered too (there is no principal remove);
# its key is deleted. Prints PASS or FAIL (exit 0 / 1). It never prints keys or tokens, never reads
# Orca's runtime files and never reads Slack.
set -uo pipefail

CLI=${ORCA_SMOKE_CLI:-/usr/bin/orca-ide}
AGENT=claude
WORKTREE=
TIMEOUT_S=${ORCA_SMOKE_TIMEOUT_S:-300}
while [ $# -gt 0 ]; do
  case $1 in
    --worktree) WORKTREE=${2:-}; shift 2 ;;
    --agent) AGENT=${2:-}; shift 2 ;;
    -h | --help) sed -n 2,26p "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -n "$WORKTREE" ] || { echo "usage: $0 --worktree <selector> [--agent claude|codex]" >&2; exit 2; }
case $AGENT in claude | codex) ;; *) echo "--agent must be claude or codex" >&2; exit 2 ;; esac
command -v jq > /dev/null || { echo "FAIL: jq is required"; exit 1; }
if [ -n "${ORCA_TERMINAL_HANDLE:-}${ORCA_SESSION_ID:-}${ORCA_ORCHESTRATION_SESSION:-}" ]; then
  echo "FAIL: run this from a plain ssh shell, not inside an Orca chat or terminal"; exit 1
fi

TAG=ei-smoke-$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')
TMP=$(mktemp -d "${TMPDIR:-/tmp}/$TAG.XXXXXX")
chmod 700 "$TMP"
KEY=$TMP/inbox.key
SESSION=
ROUTE_ADDED=0
failures=()
fail() { failures+=("$1"); echo "  fail: $1"; }
step() { echo "- $1"; }
# o <name> <args...>: run the CLI with --json; its output goes to $TMP/<name>.json, never to the screen.
o() { local n=$1; shift; "$CLI" "$@" --json > "$TMP/$n.json" 2> "$TMP/$n.err"; }
why() { for f in json err; do jq -r '.error.code? // empty' "$TMP/$1.$f" 2> /dev/null; done | head -1; }

cleanup() {
  trap - EXIT INT TERM
  echo "- cleanup"
  if [ "$ROUTE_ADDED" = 1 ]; then
    o route-remove chat external-route remove --route "$TAG" || echo "  could not remove route $TAG: $(why route-remove)"
  fi
  if [ -n "$SESSION" ]; then
    echo "  throwaway chat left in the workspace: $TAG (session $SESSION); delete it in Orca or keep the workspace hidden"
  fi
  rm -rf "$TMP"
  if [ ${#failures[@]} -eq 0 ] && [ "${FINISHED:-0}" = 1 ]; then
    echo "PASS external inbox smoke ($AGENT)"; exit 0
  fi
  [ "${FINISHED:-0}" = 1 ] || [ ${#failures[@]} -gt 0 ] || failures+=("interrupted")
  echo "FAIL external inbox smoke ($AGENT): ${failures[*]}"; exit 1
}
trap cleanup EXIT INT TERM

step "capabilities"
o caps chat external-capabilities || { fail "external-capabilities: $(why caps)"; exit 1; }

step "launch a throwaway $AGENT chat ($TAG)"
o launch agent launch --agent "$AGENT" --surface chat --worktree "$WORKTREE" \
  --prompt "Smoke test chat for the external inbox. Reply with the single word ok to every message."
SESSION=$(jq -r '.. | .sessionId? // empty' "$TMP/launch.json" 2> /dev/null | head -1)
[ -n "$SESSION" ] || { fail "launch: no chat session ($(why launch))"; exit 1; }
o rename chat rename --session "$SESSION" --name "$TAG" || { fail "rename: $(why rename)"; exit 1; }

step "principal and route"
o principal chat external-principal add --principal "$TAG" --key-file "$KEY" || { fail "principal add: $(why principal)"; exit 1; }
o route chat external-route add --route "$TAG" --principal "$TAG" --chat "$TAG" || { fail "route add: $(why route)"; exit 1; }
ROUTE_ADDED=1
GEN=$(jq -r '.result.route.generation // 1' "$TMP/route.json")
[ "$(jq -r '.result.route.chat.label // empty' "$TMP/route.json")" = "$TAG" ] || { fail "route bound to another chat"; exit 1; }

record() { # record <n>: one synthetic Slack-shaped record
  local ts; ts="1796475600.$(printf '%06d' "$1")"
  jq -n --arg n "$1" --arg ts "$ts" --arg tag "$TAG" '{
    external_id: "TSMOKE:ASMOKE:Ev\($n):\($tag)", message_version_id: "TSMOKE:CSMOKE:\($ts):\($ts):\($tag)",
    source_event_id: "Ev\($n)", team_id: "TSMOKE", receiving_app_id: "ASMOKE", channel_id: "CSMOKE",
    message_ts: $ts, author: { user_id: "USMOKE" },
    text: "external inbox smoke message \($n); reply with ok only" }'
}
request() { # request <file> <n>...
  local f=$1; shift
  for n in "$@"; do record "$n"; done | jq -s --arg route "$TAG" --argjson gen "$GEN" \
    '{ version: 1, source: "slack", route_id: $route, route_generation: $gen, records: . }' > "$f"
}

step "enqueue 3 records, one of them replayed"
request "$TMP/a.req" 1 2
request "$TMP/b.req" 2 3
o enq-a chat enqueue-external --input-file "$TMP/a.req" --key-file "$KEY" || { fail "enqueue A: $(why enq-a)"; exit 1; }
o enq-b chat enqueue-external --input-file "$TMP/b.req" --key-file "$KEY" || { fail "enqueue B: $(why enq-b)"; exit 1; }
RECEIPT_A=$(jq -r '.result.receipt_id' "$TMP/enq-a.json")
RECEIPT_B=$(jq -r '.result.receipt_id' "$TMP/enq-b.json")
[ "$(jq -r '[.result.records[].disposition] | join(",")' "$TMP/enq-a.json")" = accepted,accepted ] || fail "request A not accepted,accepted"
[ "$(jq -r '[.result.records[].disposition] | join(",")' "$TMP/enq-b.json")" = duplicate,accepted ] || fail "request B not duplicate,accepted"
REC2_A=$(jq -r '.result.records[1].record_id' "$TMP/enq-a.json")
REC2_B=$(jq -r '.result.records[0].record_id' "$TMP/enq-b.json")
[ "$REC2_A" = "$REC2_B" ] || fail "the replayed record got a new record id"
# An identical retry answers the original receipt.
o enq-a2 chat enqueue-external --input-file "$TMP/a.req" --key-file "$KEY" || fail "retry of A: $(why enq-a2)"
[ "$(jq -r '"\(.result.receipt_id) \(.result.replayed)"' "$TMP/enq-a2.json")" = "$RECEIPT_A true" ] || fail "retry of A did not replay its receipt"

step "wait for the turn (up to ${TIMEOUT_S}s)"
IDS=()
for n in 1 2 3; do IDS+=(--external-id "TSMOKE:ASMOKE:Ev$n:$TAG"); done
seen_delivered=0
deadline=$((SECONDS + TIMEOUT_S))
states=
while [ $SECONDS -lt $deadline ]; do
  if o status chat external-status --route "$TAG" "${IDS[@]}" --key-file "$KEY"; then
    now=$(jq -r '[.result.records[].state] | join(",")' "$TMP/status.json")
    [ "$now" = "$states" ] || echo "  states: $now"
    states=$now
    jq -e '[.result.records[].state] | any(. == "submitted" or . == "turn_started")' "$TMP/status.json" > /dev/null && seen_delivered=1
    jq -e '[.result.records[].state] | any(. == "refused" or . == "fenced" or . == "outcome_unknown" or . == "held")' \
      "$TMP/status.json" > /dev/null && { fail "a record is $(jq -r '[.result.records[] | "\(.state):\(.reason // "")"] | join(",")' "$TMP/status.json")"; break; }
    jq -e '(.result.records | length) == 3 and all(.result.records[]; .state == "turn_finished")' "$TMP/status.json" > /dev/null && break
  fi
  sleep 1
done
if jq -e '(.result.records | length) == 3 and all(.result.records[]; .state == "turn_finished")' "$TMP/status.json" > /dev/null 2>&1; then
  [ "$seen_delivered" = 1 ] || fail "turn_finished without submitted being seen first"
  [ "$(jq -r '[.result.records[].record_id] | unique | length' "$TMP/status.json")" = 3 ] || fail "not 3 distinct records"
  [ "$(jq -r '.result.unknown_external_ids | length' "$TMP/status.json")" = 0 ] || fail "unknown external ids"
  jq -e 'all(.result.records[]; .batch_id != null)' "$TMP/status.json" > /dev/null || fail "a finished record has no batch"
  o status-b chat external-status --receipt "$RECEIPT_B" --key-file "$KEY" || fail "status by receipt: $(why status-b)"
  [ "$(jq -r '[.result.records[].record_id] | map(select(. == "'"$REC2_A"'")) | length' "$TMP/status-b.json")" -le 1 ] \
    || fail "the replayed record shows twice"
else
  [ ${#failures[@]} -gt 0 ] || fail "records not turn_finished within ${TIMEOUT_S}s (last: ${states:-none})"
fi
FINISHED=1
