#!/usr/bin/env bash
# gate-post-ci.sh <deb-file-name-in-artifacts> <official-version> [--no-smoke]
#   e.g. gate-post-ci.sh orca-ide_1.4.282+overhedge.44.gca5f3e2690_amd64.deb 1.4.282
#
# Post-CI gate, after ci-build.sh + fetch-and-verify.sh put the deb into ~/overhedge-build/artifacts.
# On orca-ide, nothing live touched (throwaway containers only):
#   1. static-compare.sh  patched deb vs the official deb of the same version (structural diff;
#      content-hashed chunks and mobile-web assets are not "missing files")
#   2. smoke.sh           throwaway container: install, serve stays up, CLI matrix, RPC probe
#   3. live-e2e.sh        throwaway container: four throwaway chats, chat send/reply/refusals, RPCs
# Writes state/gate/<sha>/postci.env (RESULT=pass|fail), where <sha> is the commit named in the
# deb's version (+overhedge.<n>.g<sha10>). release.sh requires it, plus gate.sh's premerge record.
# --no-smoke skips smoke.sh (records the gate as failed: use it only to iterate).
# With GATE_REMOTE set (update.conf; UPDATE-RUNBOOK 4.6.2) smoke.sh and live-e2e.sh run on that
# host, side by side, with the deb copied there; logs and records stay here. static-compare.sh
# (no Docker) always runs here.
# Exit 0 pass, 1 fail, 2 usage.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
. "$here/lib.sh"
ovh_load_conf
[ $# -ge 2 ] || { sed -n '2,16p' "$0"; exit 2; }
DEB=$1; OFFV=$2; shift 2; smoke=1
while [ $# -gt 0 ]; do case "$1" in --no-smoke) smoke=0 ;; *) echo "unknown arg $1" >&2; exit 2 ;; esac; shift; done
DEB=$(basename "$DEB")
[[ "$DEB" =~ ^orca-ide_${OFFV//./\\.}\+overhedge\.([0-9]+)\.g([0-9a-f]{10})_amd64\.deb$ ]] || { echo "deb name $DEB is not orca-ide_$OFFV+overhedge.<n>.g<sha10>_amd64.deb" >&2; exit 2; }
n=${BASH_REMATCH[1]}; sha10=${BASH_REMATCH[2]}
[ -f "$OVH_ARTIFACTS/$DEB" ] || { echo "missing $OVH_ARTIFACTS/$DEB (run fetch-and-verify.sh first)" >&2; exit 2; }
F=$OVH_HOME/fork
git -C "$F" fetch -q --prune origin 2>/dev/null
sha=$(git -C "$F" rev-parse -q --verify "$sha10^{commit}") || { echo "commit $sha10 is not in $F" >&2; exit 1; }
L=$OVH_LOGS/gate-post-ci-$sha10; mkdir -p "$L"
log "post-CI gate $sha (build $n)"
[ "$(ovh_gate_get "$sha" premerge RESULT)" = pass ] || echo "note: no passing pre-merge gate for $sha yet (gate.sh $sha); release.sh needs both"

where=$(ovh_gate_where)
[ "$where" != none ] || { echo "gate host $GATE_REMOTE unreachable (GATE_REMOTE_FALLBACK=$GATE_REMOTE_FALLBACK)" >&2; exit 1; }
RH=$(ovh_gate_remote_dir)
if [ "$where" = remote ]; then gate_host=${GATE_REMOTE#*@}; else gate_host=$(hostname); fi
if [ "$where" = remote ]; then
  log "smoke and live E2E on $GATE_REMOTE (cgroup $GATE_REMOTE_CGROUP)"
  # Keep the 3 newest debs there (ours only; the scripts dir is mirrored each run).
  { ovh_remote_sync_scripts "$here" \
    && ovh_rssh "mkdir -p '$RH/artifacts' && cd '$RH/artifacts' && ls -1t orca-ide_*.deb 2>/dev/null | tail -n +4 | xargs -r rm -f" \
    && ovh_rsync "$OVH_ARTIFACTS/$DEB" "$GATE_REMOTE:$RH/artifacts/"; } \
    || { echo "could not copy the scripts and $DEB to $GATE_REMOTE" >&2; exit 1; }
  ovh_gate_wait_for_host
fi
# sub <script> <args...>: runs one of this tooling's scripts here or on the gate host.
sub() {
  if [ "$where" = remote ]; then
    ovh_rssh "OVH_HOME='$RH' OVH_DOCKER_CGROUP='$GATE_REMOTE_CGROUP' bash '$RH/scripts/$1' $(printf "'%s' " "${@:2}")"
  else
    "$here/$1" "${@:2}"
  fi
}

failed=""
"$here/static-compare.sh" "$OVH_ARTIFACTS/$DEB" "$OFFV" > "$L/static-compare.txt" 2>&1; sc=$?
echo "$( [ $sc = 0 ] && echo PASS || echo FAIL ) static-compare (exit $sc) — $L/static-compare.txt"
[ $sc = 0 ] || { failed="$failed static_compare"; grep -A12 -E 'DIFFER|MISSING|^< |^> ' "$L/static-compare.txt" | head -25 | sed 's/^/        /'; }
sm=skipped; sm_pid=""
# Remote: smoke runs next to live-e2e (3 CPUs each inside the slice); here they stay one after the other.
if [ "$smoke" = 1 ]; then
  if [ "$where" = remote ]; then sub smoke.sh "gate-$sha10" "$DEB" > "$L/smoke.txt" 2>&1 & sm_pid=$!
  else sub smoke.sh "gate-$sha10" "$DEB" > "$L/smoke.txt" 2>&1; sm=$?; fi
fi
sub live-e2e.sh "$DEB" --label "gate-$sha10" > "$L/live-e2e.txt" 2>&1; le=$?
[ -z "$sm_pid" ] || { wait "$sm_pid"; sm=$?; }
if [ "$where" = remote ]; then
  # The detail files (install, CLI matrix, serve logs, E2E output) next to the local logs.
  ovh_rsync "$GATE_REMOTE:$RH/smoke/gate-$sha10/" "$L/smoke/" 2>/dev/null
  ovh_rsync "$GATE_REMOTE:$RH/live-e2e/gate-$sha10/out/" "$L/live-e2e-out/" 2>/dev/null
  echo "HOST=$gate_host" > "$L/gate-host.txt"
fi
if [ "$smoke" = 1 ]; then
  echo "$( [ $sm = 0 ] && echo PASS || echo FAIL ) smoke (exit $sm) — $L/smoke.txt"
  [ $sm = 0 ] || { failed="$failed smoke"; tail -5 "$L/smoke.txt" | sed 's/^/        /'; }
else
  echo "SKIP  smoke (--no-smoke)"; failed="$failed smoke_skipped"
fi
echo "$( [ $le = 0 ] && echo PASS || echo FAIL ) live-e2e (exit $le, $(grep -E '^E2E ' "$L/live-e2e.txt")) — $L/live-e2e.txt"
[ $le = 0 ] || { failed="$failed live_e2e"; grep '^FAIL' "$L/live-e2e.txt" | head -10 | sed 's/^/        /'; }
failed=${failed# }
if [ -z "$failed" ]; then
  ovh_gate_record "$sha" postci pass "DEB=$DEB" "BUILD=$n" "LOGS=$L" "GATE_HOST=$gate_host"
  echo "GATE PASS (post-CI) $sha build $n"
  exit 0
fi
ovh_gate_record "$sha" postci fail "DEB=$DEB" "BUILD=$n" "FAILED=$failed" "LOGS=$L" "GATE_HOST=$gate_host"
echo "GATE FAIL (post-CI) $sha build $n: $failed"
exit 1
