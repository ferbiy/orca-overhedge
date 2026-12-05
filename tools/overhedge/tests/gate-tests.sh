#!/usr/bin/env bash
# shellcheck disable=SC2015,SC2181,SC2030,SC2031,SC2016  # literal $(...) test data stays unexpanded; "cond && ok || bad": ok/bad always return 0; stubs change PATH in subshells on purpose
# shellcheck source-path=SCRIPTDIR/..
# Tests of the release gate's shell logic, in a disposable container (never on a host with a real
# ~/overhedge-build): run-gate-tests.sh starts ubuntu:24.04 with git, dpkg, nodejs and shellcheck
# and runs this file there. Everything lives under a scratch OVH_HOME; `gh` is a stub.
# Covers: ovh_static_structural_missing, ovh_gate_record / ovh_gate_get / ovh_gate_check,
# gate.sh --accept-visual refusals and acceptance, gate.sh --status, release.sh refusing a commit
# without a passing gate (also --dry-run), passing with one, --override-gate needing --by and
# logging, the remote gate host selection (ovh_gate_where) and shellcheck over every gate script.
set -uo pipefail
T=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)   # tools/overhedge (read-only is fine)
W=$(mktemp -d); export OVH_HOME=$W/ovh HOME=$W/home
mkdir -p "$OVH_HOME/artifacts" "$HOME"
pass=0; fails=0
ok() { echo "ok   $1"; pass=$((pass + 1)); }
bad() { echo "FAIL $1${2:+: $2}"; fails=$((fails + 1)); }
check() { local name=$1; shift; if "$@"; then ok "$name"; else bad "$name"; fi; }
# shellcheck source=lib.sh
. "$T/lib.sh"

# ---- static-compare filter
missing=$(printf '%s\n' \
  ./opt/Orca/resources/app.asar.unpacked/out/main/chunks/accounts-CXv1JzNv.js \
  ./opt/Orca/resources/app.asar.unpacked/out/mobile-web/assets/0123456789abcdef.js \
  ./opt/Orca/resources/app.asar.unpacked/out/mobile-web/assets/0123456789abcdef.js.br \
  ./opt/Orca/resources/orcad-template/out/mobile-web/assets/fedcba9876543210.css.gz \
  ./opt/Orca/resources/x/index-Ab_9-xYz.css \
  ./opt/Orca/resources/x/thing.js.map \
  ./opt/Orca/resources/app.asar \
  ./opt/Orca/resources/x/mobile-web/index.html \
  ./opt/Orca/resources/x/0123456789abcdeg.js \
  ./usr/share/applications/orca-ide.desktop | ovh_static_structural_missing)
want=$(printf '%s\n' ./opt/Orca/resources/app.asar ./opt/Orca/resources/x/mobile-web/index.html \
  ./opt/Orca/resources/x/0123456789abcdeg.js ./usr/share/applications/orca-ide.desktop)
[ "$missing" = "$want" ] && ok "static filter keeps only structural files" || bad "static filter" "$(printf '%s' "$missing" | tr '\n' ' ')"
[ -z "$(printf '' | ovh_static_structural_missing)" ] && ok "static filter: empty in, empty out" || bad "static filter empty"

# ---- records
S1=1111111111111111111111111111111111111111; S2=2222222222222222222222222222222222222222
check "check fails without records" bash -c ". '$T/lib.sh'; ! ovh_gate_check $S1 2>/dev/null"
ovh_gate_check $S1 2> "$W/why.txt"; grep -q "no premerge gate record" "$W/why.txt" && ok "check says which record is missing" || bad "missing-record message"
ovh_gate_record $S1 premerge pass "BASE=abc" "NOTE=two
lines"
check "premerge only is not enough" bash -c ". '$T/lib.sh'; ! ovh_gate_check $S1 2>/dev/null"
ovh_gate_record $S1 postci fail "FAILED=live_e2e"
ovh_gate_check $S1 2> "$W/why.txt"; grep -q "postci gate for $S1 is 'fail' (live_e2e)" "$W/why.txt" && ok "a failed stage is reported with its steps" || bad "failed-stage message" "$(cat "$W/why.txt")"
ovh_gate_record $S1 postci pass
check "both stages pass -> check passes" ovh_gate_check $S1
check "records are per commit" bash -c ". '$T/lib.sh'; ! ovh_gate_check $S2 2>/dev/null"
[ "$(ovh_gate_get $S1 premerge NOTE)" = "two lines" ] && ok "values stay on one line" || bad "multi-line value"
check "record refuses a short sha" bash -c ". '$T/lib.sh'; ! ovh_gate_record abc premerge pass 2>/dev/null"
check "record refuses a bad stage" bash -c ". '$T/lib.sh'; ! ovh_gate_record $S1 deploy pass 2>/dev/null"
check "check refuses a short sha" bash -c ". '$T/lib.sh'; ! ovh_gate_check ${S1:0:10} 2>/dev/null"

# ---- gate.sh --accept-visual (no clone: full shas are taken as is)
G=$OVH_HOME/gate; RUN=$G/runs/$S2
mkdir -p "$RUN/shots" "$RUN/visual"
printf 'install=0\nrpc_catalog=0\ntc=0\nlint=1\ntests=0\nmobile_web=0\nfmt=0\nshots=0\nvisual=1\n' > "$RUN/results.env"
echo '{"summary":{"anomalies":0,"edge_tight_new":0}}' > "$RUN/visual/report.json"
printf 'png' > "$RUN/shots/a.light.png"
out=$("$T/gate.sh" --accept-visual $S2 2>&1); [ $? = 2 ] && ok "accept needs --by" || bad "accept without --by" "$out"
out=$("$T/gate.sh" --accept-visual $S2 --by tester 2>&1); rc=$?
[ $rc = 1 ] && grep -q "other steps failed.*lint=1" <<<"$out" && ok "accept refused when another step failed" || bad "accept with failed lint" "$rc $out"
mkdir -p "$OVH_HOME/visual-baseline"
out=$("$T/gate.sh" --accept-visual $S2 --by tester --allow-failed "seed the baseline" 2>&1); rc=$?
[ $rc = 0 ] && [ -f "$OVH_HOME/visual-baseline/a.light.png" ] && [ "$(ovh_gate_get $S2 premerge RESULT)" = fail ] && ok "--allow-failed updates the baseline, gate stays failed" || bad "allow-failed" "$rc $out"
grep -q "why=seed the baseline" "$OVH_HOME/state/gate/overrides.log" && ok "--allow-failed is logged" || bad "allow-failed log"
rm -rf "$OVH_HOME/visual-baseline" "$OVH_HOME/visual-baseline-history"
sed -i 's/^lint=1/lint=0/' "$RUN/results.env"
echo '{"summary":{"anomalies":1,"edge_tight_new":0}}' > "$RUN/visual/report.json"
out=$("$T/gate.sh" --accept-visual $S2 --by tester 2>&1); rc=$?
[ $rc = 1 ] && grep -q "broken-looking" <<<"$out" && ok "accept refused for a flagged render" || bad "accept flagged" "$rc $out"
mkdir -p "$OVH_HOME/visual-baseline"; printf 'old' > "$OVH_HOME/visual-baseline/old.png"; echo "SHA=$S1" > "$OVH_HOME/visual-baseline/BASELINE.txt"
out=$("$T/gate.sh" --accept-visual $S2 --by tester --allow-flagged "known blank placeholder" 2>&1); rc=$?
[ $rc = 0 ] && ok "accept with --allow-flagged" || bad "accept allow-flagged" "$rc $out"
grep -q "by=tester.*why=known blank placeholder" "$OVH_HOME/state/gate/overrides.log" && ok "allow-flagged is logged" || bad "allow-flagged log"
[ -f "$OVH_HOME/visual-baseline/a.light.png" ] && [ ! -f "$OVH_HOME/visual-baseline/old.png" ] && ok "baseline replaced by the run's screenshots" || bad "baseline content"
ls "$OVH_HOME/visual-baseline-history/"*-111111111*/old.png >/dev/null 2>&1 && ok "previous baseline archived" || bad "baseline history"
grep -q "ACCEPTED_BY=tester" "$OVH_HOME/visual-baseline/BASELINE.txt" && ok "BASELINE.txt names the approver" || bad "BASELINE.txt"
[ "$(ovh_gate_get $S2 premerge RESULT)" = pass ] && [ "$(ovh_gate_get $S2 premerge VISUAL)" = accepted ] && ok "accept marks the premerge gate passed" || bad "premerge after accept"
grep -q "$S2" "$OVH_HOME/state/gate/accepts.log" && ok "accept logged" || bad "accepts.log"
out=$("$T/gate.sh" --status $S1 2>&1); [ $? = 0 ] && grep -q "GATE OK" <<<"$out" && ok "--status: GATE OK" || bad "--status ok" "$out"
out=$("$T/gate.sh" --status $S2 2>&1); [ $? = 1 ] && grep -q "no postci gate record" <<<"$out" && ok "--status: missing post-CI record" || bad "--status missing" "$out"

# ---- release.sh refuses without a gate (fake fork, fake deb, gh stub)
V=9.9.9; U=$W/upstream.git; O=$W/origin.git; F=$OVH_HOME/fork
git init -q --bare "$U"; git init -q --bare "$O"
git init -q -b main "$W/seed"
gc() { git -C "$W/seed" -c user.email=t@t -c user.name=t "$@"; }
gc commit -q --allow-empty -m upstream; gc tag "v$V"; gc push -q "$U" main "v$V"
gc commit -q --allow-empty -m patch; SHA=$(gc rev-parse HEAD); gc push -q "$O" "HEAD:refs/heads/overhedge/main"
git clone -q "$O" "$F"; git -C "$F" remote add upstream "$U"
mkdir -p "$W/pkg/DEBIAN"
printf 'Package: orca-ide\nVersion: %s+overhedge.7.g%s\nArchitecture: amd64\nMaintainer: t\nDescription: t\n' "$V" "${SHA:0:10}" > "$W/pkg/DEBIAN/control"
DEB=$OVH_HOME/artifacts/orca-ide_${V}+overhedge.7.g${SHA:0:10}_amd64.deb
dpkg-deb -q --build "$W/pkg" "$DEB" >/dev/null 2>&1 || dpkg-deb --build "$W/pkg" "$DEB" >/dev/null
(cd "$OVH_HOME/artifacts" && sha256sum "$(basename "$DEB")" > SHA256SUMS)
mkdir -p "$W/bin"; printf '#!/bin/sh\nexit 0\n' > "$W/bin/gh"; chmod +x "$W/bin/gh"; export PATH=$W/bin:$PATH
out=$("$T/release.sh" --deb "$DEB" --dry-run 2>&1); rc=$?
[ $rc = 1 ] && grep -q "REFUSED: no passing release gate for $SHA" <<<"$out" && grep -q "gate.sh $SHA" <<<"$out" && ok "release.sh --dry-run refuses without a gate" || bad "release refusal" "$rc $(tail -5 <<<"$out")"
out=$("$T/release.sh" --deb "$DEB" --override-gate "hotfix" --dry-run 2>&1); [ $? = 2 ] && ok "override needs --by" || bad "override without --by"
out=$("$T/release.sh" --deb "$DEB" --override-gate "gate host down" --by tester --dry-run 2>&1); rc=$?
[ $rc = 0 ] && grep -q "WARN release gate NOT passed" <<<"$out" && grep -q "^DRY-RUN" <<<"$out" && ok "override lets a dry run through with a WARN" || bad "override dry run" "$rc $(tail -5 <<<"$out")"
grep -q "gate host down" "$OVH_HOME/state/gate/overrides.log" 2>/dev/null && bad "a dry run must not log an override" || ok "a dry run does not log an override"
ovh_gate_record "$SHA" premerge pass; ovh_gate_record "$SHA" postci fail "FAILED=smoke"
out=$("$T/release.sh" --deb "$DEB" --dry-run 2>&1); [ $? = 1 ] && ok "release.sh refuses a failed post-CI gate" || bad "release with failed postci"
ovh_gate_record "$SHA" postci pass
out=$("$T/release.sh" --deb "$DEB" --dry-run 2>&1); rc=$?
[ $rc = 0 ] && grep -q "OK release gate passed for $SHA" <<<"$out" && ok "release.sh --dry-run passes with both gates" || bad "release with gate" "$rc $(tail -5 <<<"$out")"

# ---- remote gate host selection (ssh is a stub: "up" answers ok, anything else fails)
mkdir -p "$W/bin"
cat > "$W/bin/ssh" <<'EOF'
#!/bin/bash
for a in "$@"; do case "$a" in *@up) echo ok; exit 0 ;; esac; done
exit 255
EOF
chmod +x "$W/bin/ssh"
where_with() { (PATH=$W/bin:$PATH; GATE_REMOTE=$1; GATE_REMOTE_FALLBACK=$2; ovh_gate_where 2>/dev/null); }
[ "$(where_with "" local)" = local ] && ok "no GATE_REMOTE: the gate runs here" || bad "where unset"
[ "$(where_with ci@up local)" = remote ] && ok "reachable GATE_REMOTE: the gate runs there" || bad "where remote"
[ "$(where_with ci@down local)" = local ] && ok "unreachable GATE_REMOTE, fallback local: runs here" || bad "where fallback local"
[ "$(where_with ci@down fail)" = none ] && ok "unreachable GATE_REMOTE, fallback fail: refuses" || bad "where fallback fail"
d1=$(OVH_HOME=/a/overhedge-build ovh_gate_remote_dir); d2=$(OVH_HOME=/b/overhedge-build ovh_gate_remote_dir)
[[ "$d1" =~ ^$GATE_REMOTE_HOME/[0-9a-f]{8}$ ]] && [ "$d1" != "$d2" ] && [ "$d1" = "$(OVH_HOME=/a/overhedge-build ovh_gate_remote_dir)" ] \
  && ok "each OVH_HOME gets its own stable dir on the gate host" || bad "remote dir per caller" "$d1 $d2"

# ---- ci-build.sh finds the run it dispatched (gh stub: no runs on the first two lists, then a
# stale run, another commit's run and ours; a failing call in between)
if command -v jq >/dev/null; then
  mkdir -p "$W/ghbin"; echo 0 > "$W/gh-calls"
  cat > "$W/ghbin/gh" <<'EOF'
#!/bin/bash
n=$(( $(cat "$GH_CALLS") + 1 )); echo "$n" > "$GH_CALLS"
[ "$n" = 3 ] && exit 1
# Like GitHub on build 53: a list filtered with --event / --branch leaves fresh runs out.
filtered=""; jq_filter=""
while [ $# -gt 0 ]; do case "$1" in --jq) jq_filter=$2 ;; --event|--branch) filtered=1 ;; esac; shift; done
if [ "$n" -le 2 ] || [ -n "$filtered" ]; then echo '[]'; else cat <<'J'
[{"databaseId":5,"createdAt":"2026-12-02T10:00:30Z","displayTitle":"Overhedge server deb + mac app aaaa","event":"push","headBranch":"overhedge/ci"},
 {"databaseId":4,"createdAt":"2026-12-02T10:00:25Z","displayTitle":"Overhedge server deb + mac app aaaa","event":"workflow_dispatch","headBranch":"overhedge/other"},
 {"databaseId":3,"createdAt":"2026-12-02T10:00:20Z","displayTitle":"Overhedge server deb + mac app aaaa","event":"workflow_dispatch","headBranch":"overhedge/ci"},
 {"databaseId":2,"createdAt":"2026-12-02T10:00:10Z","displayTitle":"Overhedge server deb + mac app bbbb","event":"workflow_dispatch","headBranch":"overhedge/ci"},
 {"databaseId":1,"createdAt":"2026-12-02T09:00:00Z","displayTitle":"Overhedge server deb + mac app aaaa","event":"workflow_dispatch","headBranch":"overhedge/ci"}]
J
fi | jq -r "$jq_filter"
EOF
  chmod +x "$W/ghbin/gh"
  id=$(PATH=$W/ghbin:$PATH GH_CALLS=$W/gh-calls OVH_DISPATCH_WAITS="0 0 0 0 0" ovh_find_dispatched_run x.yml 2026-12-02T10:00:00Z aaaa)
  [ "$id" = 3 ] && [ "$(cat "$W/gh-calls")" = 4 ] && ok "dispatched run found in the unfiltered list (event, branch, time, ref in jq) after empty lists and a failing call" || bad "find dispatched run" "id=$id calls=$(cat "$W/gh-calls")"
  echo 0 > "$W/gh-calls"
  PATH=$W/ghbin:$PATH GH_CALLS=$W/gh-calls OVH_DISPATCH_WAITS="0 0" ovh_find_dispatched_run x.yml 2026-12-02T10:00:00Z aaaa >/dev/null \
    && bad "gives up when the run never shows" || ok "gives up (exit 1) when the run never shows within the waits"
else
  bad "jq not installed"
fi

# ---- a passing pre-merge record carries over to a commit with the same tree
R=$W/repo; mkdir -p "$R"; gitc() { git -C "$R" -c user.name=t -c user.email=t@t "$@"; }
gitc init -q; echo a > "$R/f"; gitc add f; gitc commit -q -m a; A=$(gitc rev-parse HEAD)
gitc commit -q --allow-empty -m "merge-like, same tree"; B=$(gitc rev-parse HEAD)
echo c > "$R/f"; gitc commit -q -am c; C=$(gitc rev-parse HEAD)
gitc commit -q --allow-empty -m "same tree as c"; D=$(gitc rev-parse HEAD)
gitc commit -q --allow-empty -m "same tree as c again"; E=$(gitc rev-parse HEAD)
ovh_gate_record "$A" premerge pass "BASE=base0" "VISUAL=accepted" "ACCEPTED_BY=tester" "CONTACT_SHEET=/x/index.html"
ovh_gate_record "$C" premerge fail "FAILED=visual"
from=$(ovh_gate_carry "$R" "$B")
[ "$from" = "$A" ] && [ "$(ovh_gate_get "$B" premerge RESULT)" = pass ] && [ "$(ovh_gate_get "$B" premerge CARRIED_FROM)" = "$A" ] \
  && [ "$(ovh_gate_get "$B" premerge NOTE)" = "carried from $A, same tree" ] && [ "$(ovh_gate_get "$B" premerge TREE)" = "$(gitc rev-parse "$B^{tree}")" ] \
  && [ "$(ovh_gate_get "$B" premerge VISUAL)" = accepted ] && [ "$(ovh_gate_get "$B" premerge ACCEPTED_BY)" = tester ] \
  && ok "same tree as a passing commit (no TREE= in its record): pass carried, with the note and the accept" || bad "carry" "from=$from $(cat "$OVH_GATE_DIR/$B/premerge.env" 2>/dev/null)"
ovh_gate_carry "$R" "$D" >/dev/null && bad "a failed record must not carry" || ok "a failed record does not carry"
[ -f "$OVH_GATE_DIR/$D/premerge.env" ] && bad "nothing written when nothing carries" || ok "nothing written when nothing carries"
ovh_gate_record "$D" premerge pass "TREE=$(gitc rev-parse "$D^{tree}")"
[ "$(ovh_gate_carry "$R" "$E")" = "$D" ] && ok "a pass on the same tree carries even when another same-tree commit failed" || bad "carry past a failed one"
ovh_gate_record "$E" premerge fail "FAILED=lint"
[ "$(ovh_gate_same_tree_pass "$R" "$C")" = "$D" ] && ok "a commit with its own failed record still finds the same-tree pass" || bad "same-tree lookup"
ovh_gate_same_tree_pass "$R" 0000000000000000000000000000000000000000 >/dev/null && bad "unknown commit" || ok "an unknown commit carries nothing"

# ---- gate.sh carries a same-tree pass even while another gate run holds the Docker lock
mkdir -p "$OVH_HOME/gate"; cp -R "$R" "$OVH_HOME/fork"
G2=$(git -C "$OVH_HOME/fork" -c user.name=t -c user.email=t@t commit -q --allow-empty -m "merge-like again" && git -C "$OVH_HOME/fork" rev-parse HEAD)
( exec 9>"$OVH_HOME/gate.lock"; flock 9; sleep 20 ) & holder=$!
sleep 1
out=$(timeout 15 "$T/gate.sh" "$G2" 2>&1); rc=$?
[ $rc = 0 ] && grep -q "carried from" <<<"$out" && [ "$(ovh_gate_get "$G2" premerge RESULT)" = pass ] \
  && ok "same-tree carry does not wait for the Docker lock" || bad "carry under a held lock" "rc=$rc $out"
git -C "$OVH_HOME/fork" -c user.name=t -c user.email=t@t commit -q --allow-empty -m "noop"; echo x > "$OVH_HOME/fork/g"
git -C "$OVH_HOME/fork" add g; git -C "$OVH_HOME/fork" -c user.name=t -c user.email=t@t commit -q -m "new tree"
H2=$(git -C "$OVH_HOME/fork" rev-parse HEAD)
out=$(timeout 15 "$T/gate.sh" "$H2" 2>&1); rc=$?
[ $rc = 1 ] && grep -q "another gate.sh is running" <<<"$out" && [ ! -f "$OVH_GATE_DIR/$H2/premerge.env" ] \
  && ok "a new tree still needs the Docker lock (refused while held, nothing recorded)" || bad "new tree under a held lock" "rc=$rc $out"
kill "$holder" 2>/dev/null; wait "$holder" 2>/dev/null

# ---- hosts this automation never deploys to (team-server is deployed by the workflow chat)
printf 'orca-ide local local\nteam-server admin@1.2.3.4 scp key=~/.ssh/x\nother user@5.6.7.8 scp\n' > "$W/hosts.conf"
h=$(OVH_HOSTS_CONF=$W/hosts.conf ovh_hosts | awk '{print $1}' | tr '\n' ' ')
[ "$h" = "orca-ide other " ] && ok "ovh_hosts leaves out team-server even when hosts.conf lists it" || bad "never-deploy hosts" "$h"
mkdir -p "$OVH_STATE/pending"; for f in team-server team-server.bak-34 orca-ide.done-55; do echo DEB=x > "$OVH_STATE/pending/$f"; done
OVH_HOSTS_CONF=$W/hosts.conf DEPLOY_POLICY=off "$T/deploy-pending.sh" >/dev/null 2>&1
[ -f "$OVH_STATE/pending/retired/team-server" ] && [ -f "$OVH_STATE/pending/retired/team-server.bak-34" ] \
  && [ ! -e "$OVH_STATE/pending/team-server" ] && [ -f "$OVH_STATE/pending/orca-ide.done-55" ] \
  && ok "deploy-pending.sh retires team-server markers and leaves the others" || bad "retire team-server markers" "$(ls -R "$OVH_STATE/pending")"
rm -rf "$OVH_STATE/pending"

# ---- the gate yields to the gate host's CI runners (load is a stub)
echo 0 > "$W/load-calls"
ovh_gate_host_load() { n=$(( $(cat "$W/load-calls") + 1 )); echo $n > "$W/load-calls"; sed -n "${n}p" "$W/loads"; }
printf '5 2.0\n4 1.0\n1 3.5\n' > "$W/loads"
out=$(OVH_SLEEP=true GATE_REMOTE_WAITS="10 20 30" ovh_gate_wait_for_host 2>&1)
[ "$(cat "$W/load-calls")" = 3 ] && grep -q "free after 30s" <<<"$out" && [ "$(grep -c "busy (runner jobs" <<<"$out")" = 2 ] \
  && ok "gate waits while 4+ runner jobs run, then goes" || bad "wait for runners" "$out"
echo 0 > "$W/load-calls"; printf '0 20.5\n0 13\n0 1\n' > "$W/loads"
out=$(OVH_SLEEP=true GATE_REMOTE_WAITS="1 1 1" ovh_gate_wait_for_host 2>&1)
[ "$(cat "$W/load-calls")" = 3 ] && grep -q "free after 2s" <<<"$out" && ok "gate waits while the load is above the limit" || bad "wait for load" "$out"
echo 0 > "$W/load-calls"; printf '6 1\n6 1\n6 1\n' > "$W/loads"
out=$(OVH_SLEEP=true GATE_REMOTE_WAITS="1 1" ovh_gate_wait_for_host 2>&1); rc=$?
[ $rc = 0 ] && grep -q "still busy after 2s.*running anyway" <<<"$out" && ok "gate runs anyway after the last wait and logs it" || bad "run anyway" "$rc $out"
echo 0 > "$W/load-calls"; printf '\n' > "$W/loads"
out=$(OVH_SLEEP=true GATE_REMOTE_WAITS="1" ovh_gate_wait_for_host 2>&1)
[ -z "$out" ] && ok "an unreadable load does not hold the gate" || bad "unknown load" "$out"
unset -f ovh_gate_host_load
# shellcheck source=lib.sh
. "$T/lib.sh"

# ---- which fixtures the gate shoots (select-fixtures.sh)
printf '%s\t%s\n' \
  overhedge/cmd-j/OverhedgeCmdJ:moveChats src/renderer/src/components/overhedge/cmd-j/OverhedgeCmdJ.fixture.tsx \
  native-chat/open-chat-mentions/OpenChatMentionChips:chips src/renderer/src/components/native-chat/open-chat-mentions/OpenChatMentionChips.fixture.tsx \
  native-chat/open-chat-mentions/OpenChatMentionChips:chipsDark src/renderer/src/components/native-chat/open-chat-mentions/OpenChatMentionChips.fixture.tsx \
  activity/sidebar/activity-inbox-v1:bellIdle src/renderer/src/components/activity/sidebar/activity-inbox-v1.fixture.tsx \
  plugins/PluginThing:x src/renderer/src/components/overhedge/plugins/PluginThing.fixture.tsx > "$W/fixtures-all.txt"
echo src/renderer/src/components/native-chat/open-chat-mentions/OpenChatMentionChips.fixture.tsx > "$W/fixture-files.txt"
sel=$(bash "$T/select-fixtures.sh" "$W/fixtures-all.txt" "$W/fixture-files.txt" | tr '\n' ' ')
[ "$sel" = "native-chat/open-chat-mentions/OpenChatMentionChips:chips native-chat/open-chat-mentions/OpenChatMentionChips:chipsDark overhedge/cmd-j/OverhedgeCmdJ:moveChats plugins/PluginThing:x " ] \
  && ok "gate shoots overhedge/** plus every fixture of the fork's changed fixture files, nothing else" || bad "fixture selection" "$sel"
sel=$(bash "$T/select-fixtures.sh" "$W/fixtures-all.txt" "$W/no-such-file.txt" | tr '\n' ' ')
[ "$sel" = "overhedge/cmd-j/OverhedgeCmdJ:moveChats plugins/PluginThing:x " ] \
  && ok "without a fixture-files list it shoots overhedge/** only (older runs)" || bad "fixture selection without list" "$sel"

# ---- slack-notify.py: no deploy news in the team channel (dry runs with fake credentials only)
if command -v python3 >/dev/null; then
  printf 'SLACK_BOT_TOKEN=xoxb-fake\nSLACK_CHANNEL=CTEAM\n' > "$W/s1.env"
  printf 'SLACK_BOT_TOKEN=xoxb-fake\nSLACK_CHANNEL=CTEAM\nSLACK_DEPLOY_CHANNEL=CDEPLOY\n' > "$W/s2.env"
  printf 'SLACK_BOT_TOKEN=xoxb-fake\nSLACK_CHANNEL=CTEAM\nSLACK_DEPLOY_CHANNEL=CTEAM\n' > "$W/s3.env"
  subj='Overhedge Orca [orca-ide]: deployed 1.4.285+overhedge.55.g0123456789'
  sn() { echo body | env -u SLACK_DEPLOY_CHANNEL RELEASE_BOT_ENV="$1" python3 "$T/slack-notify.py" notify "$2" --dry-run; }
  [[ "$(sn "$W/s1.env" "$subj")" == "not posted"* ]] && ok "deploy outcome not posted without SLACK_DEPLOY_CHANNEL" || bad "deploy default off"
  [[ "$(sn "$W/s2.env" "$subj")" == "would post to CDEPLOY:"*"build 55"* ]] && ok "deploy outcome goes to SLACK_DEPLOY_CHANNEL only" || bad "deploy channel"
  [[ "$(sn "$W/s3.env" "$subj")" == "not posted"* ]] && ok "SLACK_DEPLOY_CHANNEL equal to the team channel is refused" || bad "deploy channel = team"
  [ -z "$(sn "$W/s2.env" "Overhedge Orca: port ready")" ] && ok "non-deploy notifications are ignored" || bad "non-deploy ignored"
  ! grep -q "Servers:" "$T/slack-notify.py" && ok "release card has no server line" || bad "server line still in the card"
else
  bad "python3 not installed"
fi

# ---- lead chats: what a restart would end (lead-chats.py on a fake /proc and fake transcripts)
if command -v python3 >/dev/null; then
  P=$W/proc; mkdir -p "$P"; echo "btime 1000" > "$P/stat"
  mkproc() { # <pid> <comm> <orca session id> <claude config dir|-> <starttime ticks> <args...>
    local d=$P/$1 i; mkdir -p "$d"; echo "$2" > "$d/comm"
    { printf 'ORCA_AGENT_SESSION_ID=%s\0' "$3"; [ "$4" = - ] || printf 'CLAUDE_CONFIG_DIR=%s\0' "$4"; printf 'SECRET=x\0'; } > "$d/environ"
    : > "$d/cmdline"; for i in "${@:6}"; do printf '%s\0' "$i" >> "$d/cmdline"; done
    echo "$1 ($2) S 1 1 1 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 $5 0 0" > "$d/stat"
  }
  CC=$W/cc; mkdir -p "$CC/projects/-home-x"
  mkproc 101 claude claude_w "$CC" 100 claude --resume=u-w   # workflow: lead, alive, started at 1001
  mkproc 102 claude claude_o "$CC" 100 claude --resume u-o   # other: not a lead, has timers
  mkproc 103 codex  codex_m - 100 codex                       # MAESTRO: lead, alive (codex)
  tu() { printf '{"type":"assistant","timestamp":"%s","message":{"content":[{"type":"tool_use","name":"%s","input":%s}]}}\n' "$1" "$2" "$3"; }
  { tu 1970-01-01T00:20:00Z CronCreate '{}'; tu 1970-01-01T00:20:01Z CronCreate '{}'; tu 1970-01-01T00:21:00Z CronDelete '{}'
    tu 1970-01-01T00:22:00Z ScheduleWakeup '{"delaySeconds":1200}'; } > "$CC/projects/-home-x/u-o.jsonl"
  tu 1970-01-01T00:00:05Z CronCreate '{}' > "$CC/projects/-home-x/u-w.jsonl"   # before its process started: gone
  cat > "$W/agents.json" <<'J'
{"ok":true,"result":{"agents":[
 {"kind":"chat","agent":"claude","state":"done","title":"workflow","orcaSessionId":"claude_w"},
 {"kind":"chat","agent":"codex","state":"done","title":"MAESTRO","orcaSessionId":"codex_m"},
 {"kind":"chat","agent":"claude","state":"done","title":"other","orcaSessionId":"claude_o"},
 {"kind":"chat","agent":"claude","state":"done","title":"planner","orcaSessionId":"claude_gone"},
 {"kind":"terminal","agent":"claude","title":"workflow","orcaSessionId":"t1"}]}}
J
  lc() { python3 "$T/lead-chats.py" --agent-list "$W/agents.json" --proc "$P" --any-uid "$@"; }
  out=$(lc --names maestro,workflow --now 1500); rc=$?
  [ $rc = 1 ] && grep -q "lead chat 'workflow' alive: claude pid 101" <<<"$out" && grep -q "lead chat 'MAESTRO' alive: codex pid 103" <<<"$out" \
    && ok "lead chats with a live provider process are alive (names in any case)" || bad "lead alive" "$rc $out"
  grep -q "'other' has 1 live session cron" <<<"$out" && grep -q "'other' has a loop wake-up pending at 00:42 UTC" <<<"$out" \
    && ok "a Claude chat's live session crons and pending loop wake-up are found" || bad "timers" "$out"
  ! grep -q "'workflow' has" <<<"$out" && ok "tool calls from before the process started do not count" || bad "old timers" "$out"
  ! grep -q -i "planner\|SECRET\|=x" <<<"$out" && ok "a chat without a provider process is not alive; no environment values printed" || bad "planner/secret" "$out"
  out=$(lc --names maestro,workflow --now 5000); grep -q "loop wake-up" <<<"$out" && bad "past wake-up still pending" "$out" || ok "a passed loop wake-up no longer counts"
  rm -rf "$P/101" "$P/102" "$P/103"; out=$(lc --names maestro,workflow --now 1500); rc=$?
  [ $rc = 0 ] && [ -z "$out" ] && ok "nothing alive -> exit 0, no output" || bad "nothing alive" "$rc $out"
  echo '{"ok":false}' > "$W/agents-bad.json"; out=$(python3 "$T/lead-chats.py" --agent-list "$W/agents-bad.json" --proc "$P" --names x); rc=$?
  [ $rc = 2 ] && ok "agent list unavailable -> exit 2 (cannot tell)" || bad "agent list failure" "$rc $out"
else
  bad "python3 not installed"
fi

# ---- lead chats: notice, postponed, nudge, defer (deploy-leads.sh with a stub orca-ide)
cat > "$W/bin/orca-stub" <<'EOF'
#!/bin/bash
printf '%s\n' "$*" >> "$STUB_LOG"
case " $* " in *" --to ghost "*) exit 1 ;; esac
exit 0
EOF
chmod +x "$W/bin/orca-stub"
{
  here=$T; ORCA_CLI=$W/bin/orca-stub; export STUB_LOG=$W/stub.log; dry=0
  DEPLOY_NOTIFY_CHATS="maestro, workflow ,ghost"
  # shellcheck source=deploy-leads.sh
  . "$T/deploy-leads.sh"
  OVH_LOG_FILE=$W/leads.log
  lead_notice 1.4.287+overhedge.58.ga92cf728df 10 2>/dev/null
  [ "$(grep -c -- 'chat send --to' "$STUB_LOG")" = 3 ] && grep -q -- "--to maestro --type status --subject Orca restart at .* UTC (build 58) --body .*install build 58 (1.4.287+overhedge.58.ga92cf728df).*re-arm" "$STUB_LOG" \
    && ok "notice goes to every lead name (trimmed) with when, what and the build" || bad "notice" "$(cat "$STUB_LOG")"
  grep -q "message to chat 'ghost'.*not sent, exit 1" "$W/leads.log" && ok "a lead name that cannot be reached is logged, not fatal" || bad "ghost" "$(cat "$W/leads.log")"
  : > "$STUB_LOG"; lead_nudge 1.4.287+overhedge.58.ga92cf728df 2>/dev/null
  grep -q -- "--to workflow .*--body Orca restarted for build 58 (1.4.287+overhedge.58.ga92cf728df); your timers/loops are gone, re-arm them." "$STUB_LOG" \
    && ok "after the restart each lead is told to re-arm its timers/loops" || bad "nudge" "$(cat "$STUB_LOG")"
  : > "$STUB_LOG"; lead_postponed 1.4.287+overhedge.58.ga92cf728df 2>/dev/null
  grep -q "postponed" "$STUB_LOG" && ok "a postponed restart is announced too" || bad "postponed" "$(cat "$STUB_LOG")"
  : > "$STUB_LOG"; dry=1; lead_notice 1.4.287+overhedge.58.ga92cf728df 10 2>/dev/null
  [ ! -s "$STUB_LOG" ] && grep -q "DRY-RUN: would send to chat 'maestro'" "$W/leads.log" && ok "--dry-run sends nothing" || bad "dry-run notice" "$(cat "$STUB_LOG")"
  printf '#!/bin/sh\necho "lead chat x alive"\nexit 1\n' > "$W/bin/leads-alive"; chmod +x "$W/bin/leads-alive"
  LEAD_CHATS_CMD=$W/bin/leads-alive
  if lead_check; then bad "lead_check alive"; else rc=$?; [ $rc = 1 ] && [ "${lead_reasons[0]}" = "lead chat x alive" ] && ok "lead_check reports an alive lead (defer)" || bad "lead_check" "$rc ${lead_reasons[*]}"; fi
  DEPLOY_NOTIFY_CHATS=""; lead_check && ok "no lead names configured -> nothing to check" || bad "empty names"
}

# ---- the agent's result file is parsed, never sourced (run 291: unquoted REASON broke run-update.sh)
printf '%s\n' 'RESULT=stopped' \
  'REASON=stop 4 + 1/3: upstream 1.4.291 replaced the store; $(touch '"$W"'/pwned) "quoted" # not a comment' \
  'DEB=' "APPIMAGE='/a b/c.AppImage'" 'MAC_ZIP="/m/x.zip"' 'PORT_TAG=overhedge-port/v1.4.291   # the port tag' \
  '# a comment line' 'EVIL=$(touch '"$W"'/pwned2)' 'PORT_SHA=abc' 'PORT_SHA=def' > "$W/result.env"
RESULT=x; REASON=x; DEB=x; APPIMAGE=x; MAC_ZIP=x; PORT_TAG=x; PORT_SHA=x; MAIN_SHA=keep
ovh_read_env "$W/result.env" RESULT REASON DEB APPIMAGE MAC_ZIP PORT_TAG PORT_SHA MAIN_SHA; rc=$?
[ $rc = 0 ] && [ "$RESULT" = stopped ] && [ "$REASON" = 'stop 4 + 1/3: upstream 1.4.291 replaced the store; $(touch '"$W"'/pwned) "quoted" # not a comment' ] \
  && ok "an unquoted REASON with spaces, quotes and \$(...) is read as plain text" || bad "REASON" "$rc [$REASON]"
[ ! -e "$W/pwned" ] && [ ! -e "$W/pwned2" ] && [ -z "${EVIL:-}" ] && ok "nothing in the result file is executed; unlisted keys are ignored" || bad "result file executed something"
[ -z "$DEB" ] && [ "$APPIMAGE" = "/a b/c.AppImage" ] && [ "$MAC_ZIP" = /m/x.zip ] && [ "$PORT_TAG" = overhedge-port/v1.4.291 ] \
  && [ "$PORT_SHA" = def ] && [ "$MAIN_SHA" = keep ] && ok "quoted, bare, commented, repeated and missing keys" || bad "result keys" "[$DEB][$APPIMAGE][$MAC_ZIP][$PORT_TAG][$PORT_SHA][$MAIN_SHA]"
ovh_read_env "$W/no-such.env" RESULT && [ "$RESULT" = stopped ] && ok "a missing result file changes nothing" || bad "missing result file"
grep -q '^ovh_read_env "\$RESULT_FILE"' "$T/run-update.sh" && ! grep -qE '^\s*\.\s+"\$RESULT_FILE"' "$T/run-update.sh" \
  && ok "run-update.sh parses the result file instead of sourcing it" || bad "run-update.sh still sources the result file"

# ---- shellcheck
if command -v shellcheck >/dev/null; then
  if (cd "$T" && shellcheck -x gate.sh gate-inside.sh select-fixtures.sh gate-post-ci.sh deploy-pending.sh deploy.sh deploy-leads.sh live-e2e.sh smoke.sh ci-build.sh fetch-and-verify.sh release.sh static-compare.sh lib.sh e2e/inside.sh e2e/claude-wrapper.sh tests/gate-tests.sh tests/run-gate-tests.sh) > "$W/sc.txt" 2>&1; then
    ok "shellcheck clean"
  else bad "shellcheck" "$(head -30 "$W/sc.txt")"; fi
else
  bad "shellcheck not installed"
fi
rm -rf "$W"
echo "GATE-TESTS passed=$pass failed=$fails"
[ "$fails" = 0 ]
