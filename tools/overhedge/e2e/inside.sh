#!/usr/bin/env bash
# shellcheck disable=SC2016,SC2015  # chat scripts expand inside the chat; pass/fail always return 0
# Runs INSIDE the throwaway live-e2e container only (see ../live-e2e.sh): headless `orca-ide
# serve` as a throwaway user, four throwaway chats driven by a fake Claude, chat routing and the
# fork's RPCs checked. Prints one "PASS <check>" / "FAIL <check>: <why>" line per check and
# "E2E passed=<n> failed=<n>" at the end; exit 1 when any check failed.
set -u
APP=/opt/Orca/orca-ide; CLI=/opt/Orca/resources/bin/orca-ide; OUT=/e2e/out
export HOME=/home/lc XDG_CONFIG_HOME=/home/lc/.config ELECTRON_DISABLE_SANDBOX=1 ORCA_BACKGROUND_LAUNCH=1 \
  ORCA_SDK_CONTRACT_TIMEOUT_MS=900000 ORCA_SDK_CONTRACT_REPORT_LOG_PATH=$OUT/claude.jsonl
mkdir -p "$HOME"
passed=0; failed=0
pass() { echo "PASS $1"; passed=$((passed + 1)); }
fail() { echo "FAIL $1: $2"; failed=$((failed + 1)); }
# expect <name> <file> <extended regex>...: every regex must match the file.
expect() {
  local name=$1 f=$2 re; shift 2
  for re in "$@"; do grep -Eq -- "$re" "$f" || { fail "$name" "no /$re/ in $(basename "$f")"; return 1; }; done
  pass "$name"
}
redact() { sed -E 's/("(authToken|token|pairingCode)": *)"[^"]*"/\1"<redacted>"/g'; }
o() { # o <log name> <orca args...>; output (redacted) to $OUT/<name>.txt, exit code appended
  local n=$1; shift
  { echo "\$ orca $*"; "$CLI" "$@" 2>&1 | redact; echo "exit=${PIPESTATUS[0]}"; } > "$OUT/$n.txt"
}
r() { ELECTRON_RUN_AS_NODE=1 "$APP" /e2e/rpc.js "$2" "$3" > "$OUT/$1.txt" 2>&1; }

# Fake Claude: four rounds of "await a user message, answer ok", so mail arriving later is answered.
python3 - <<'PY'
import json, uuid
s = json.load(open('/e2e/scenario.json'))
steps = s['steps'][:-1]
out = []
for _ in range(4):
    for st in steps:
        e = json.loads(json.dumps(st))
        if 'emit' in e:
            e['emit']['uuid'] = str(uuid.uuid4())
        out.append(e)
out.append(s['steps'][-1])
s['steps'] = out
json.dump(s, open('/tmp/scenario-rounds.json', 'w'))
PY
install -m755 /e2e/claude-wrapper.sh /usr/local/bin/claude
git init -q -b main /home/lc/repo && git -C /home/lc/repo -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
( exec dbus-run-session -- xvfb-run -a "$APP" --no-sandbox serve --port 7811 --no-pairing --json ) > "$OUT/serve.out" 2> "$OUT/serve.err" &
for _ in $(seq 90); do "$CLI" status --json > /tmp/st.json 2>&1 && grep -q '"running": true' /tmp/st.json && break; sleep 2; done
if grep -q '"running": true' /tmp/st.json; then pass "serve starts"; else fail "serve starts" "status never said running"; echo "E2E passed=$passed failed=$failed"; exit 1; fi

"$CLI" repo add --path /home/lc/repo --json > "$OUT/repo-add.txt" 2>&1 || fail "repo add" "exit $?"
ids=()
for n in 1 2 3 4; do
  "$CLI" agent launch --agent claude --surface chat --worktree path:/home/lc/repo --prompt "first turn $n" --json > "/tmp/chat$n.json" 2>&1
  ids+=("$(jq -r '.. | .sessionId? // empty' "/tmp/chat$n.json" 2>/dev/null | head -1)")
done
A=${ids[0]}; B=${ids[1]}; D1=${ids[2]}; D2=${ids[3]}
if [ -n "$A" ] && [ -n "$B" ] && [ -n "$D1" ] && [ -n "$D2" ]; then pass "four chats launched"; else fail "four chats launched" "ids: ${ids[*]}"; fi
sleep 15
o rename-a chat rename --session "$A" --name lc-alpha --json
o rename-b chat rename --session "$B" --name lc-beta --json
o rename-d1 chat rename --session "$D1" --name lc-dup --json
o rename-d2 chat rename --session "$D2" --name lc-dup --json
cat "$OUT"/rename-*.txt > "$OUT/renames.txt"
[ "$(grep -c '"applied": true' "$OUT/renames.txt")" = 4 ] && pass "chat rename (4 chats)" || fail "chat rename (4 chats)" "not all applied"
sleep 3
o chat-list chat list
expect "chat list shows the user names" "$OUT/chat-list.txt" 'lc-alpha — main' 'lc-beta — main' 'exit=0'
o chat-list-json chat list --json
expect "chat list --json" "$OUT/chat-list-json.txt" '"name": "lc-beta"' '"address": "orca_session_id:'

# As the chats themselves: the fake Claude of that chat runs /e2e/run-<id>.sh like a tool call,
# with the identity Orca injects (ORCA_AGENT_SESSION_ID).
asChat() { # <session id> <script body> -> output
  local f=$OUT/ran-$1.txt before
  before=$(wc -c < "$f" 2>/dev/null || echo 0)
  printf 'C=/opt/Orca/resources/bin/orca-ide\n%s\necho "<<done>>"\n' "$2" > "/e2e/run-$1.sh"
  for _ in $(seq 60); do [ -f "$f" ] && tail -c +$((before + 1)) "$f" | grep -q '<<done>>' && break; sleep 1; done
  tail -c +$((before + 1)) "$f" 2>/dev/null
}
asChat "$A" 'echo "identity=${ORCA_AGENT_SESSION_ID:+yes}"; $C chat send --to lc-beta --subject "live e2e" --type question --body "live e2e: hello from lc-alpha" --json; echo "exit=$?"' > "$OUT/send-as-alpha.txt"
expect "chat send as a chat (delivered, local route, by name)" "$OUT/send-as-alpha.txt" 'identity=yes' '"status": "(delivered|queued)"' '"kind": "local"' '"matchedBy": "name"' 'exit=0'
MSG=$(grep -o '"messageId": *"[^"]*"' "$OUT/send-as-alpha.txt" | head -1 | sed 's/.*"\([^"]*\)"$/\1/')
sleep 8
asChat "$B" "\$C orchestration check --json; echo \"exit=\$?\"; \$C chat reply --id '$MSG' --body 'live e2e: reply from lc-beta' --json; echo \"exit=\$?\"" > "$OUT/beta-inbox-reply.txt"
expect "recipient inbox has the message" "$OUT/beta-inbox-reply.txt" "\"id\":\"${MSG:-none}\"" 'live e2e: hello from lc-alpha'
expect "chat reply" "$OUT/beta-inbox-reply.txt" '"messageId":"msg_[0-9a-f]+"\}\}'
sleep 8
asChat "$A" '$C orchestration check --json; echo "exit=$?"' > "$OUT/alpha-inbox.txt"
expect "sender gets the reply" "$OUT/alpha-inbox.txt" '"subject":"Re: live e2e"' 'live e2e: reply from lc-beta'

o declare-chat chat send --to lc-beta --from "orca_session_id:$A" --body "x" --json
expect "a chat cannot be named with --from" "$OUT/declare-chat.txt" 'session_caller_chat_not_declarable' '"effectsApplied": false'
o ambiguous chat send --to lc-dup --from "orca_session_id:$A" --body "should not send"
expect "ambiguous name is refused" "$OUT/ambiguous.txt" 'none was picked' 'Nothing was sent' 'exit=[1-9]'
o case-insensitive chat send --to LC-BETA --from "orca_session_id:$A" --body "case-insensitive name" --dry-run
expect "name match is case-insensitive (dry run)" "$OUT/case-insensitive.txt" 'Would send to "lc-beta"' 'Dry run: nothing was sent' 'exit=0'
o unknown chat send --to nobody-by-this-name --from "orca_session_id:$A" --body "x"
expect "unknown name is refused" "$OUT/unknown.txt" 'Nothing was sent' 'exit=[1-9]'
o slash chat send --to lc-beta --from "orca_session_id:$A" --body "/clear"
expect "a leading / is refused" "$OUT/slash.txt" 'not starting with /' 'exit=[1-9]'

r rc-status agentSession.remoteControl "{\"sessionId\":\"$A\",\"action\":\"status\"}"
expect "agentSession.remoteControl status (chat)" "$OUT/rc-status.txt" '"state": "off"'
r rc-nonchat agentSession.remoteControl '{"sessionId":"no-such-chat","action":"status"}'
expect "agentSession.remoteControl on a non-chat" "$OUT/rc-nonchat.txt" 'Claude chats only'
r chat-accounts accounts.claudeChatAccounts "{\"chatIds\":[\"$A\",\"$B\",\"not-a-chat\"]}"
expect "accounts.claudeChatAccounts" "$OUT/chat-accounts.txt" '"ok": true' '"canChange": (true|false)'
r migrate-dry accounts.migrateClaudeChats "{\"unpin\":true,\"chatIds\":[\"$A\",\"$B\"],\"dryRun\":true}"
expect "accounts.migrateClaudeChats dry run" "$OUT/migrate-dry.txt" '"ok": true' '"lines"'
r directory agent.chatDirectory '{}'
expect "agent.chatDirectory" "$OUT/directory.txt" '"userName": "lc-alpha"' '"chatSessionId"'
r send-probe agent.sendToChat '{"probe":true}'
expect "agent.sendToChat refuses the CLI" "$OUT/send-probe.txt" '"ok": false' 'forbidden'

sleep 5
if pgrep -f 'serve --port 7811' >/dev/null; then pass "serve still up"; else fail "serve still up" "serve exited"; fi
crash=$(grep -ciE 'uncaught|fatal' "$OUT/serve.err" || true)
[ "${crash:-0}" = 0 ] && pass "no crash lines in serve.err" || fail "no crash lines in serve.err" "$crash lines"
echo "E2E passed=$passed failed=$failed"
[ "$failed" = 0 ]
