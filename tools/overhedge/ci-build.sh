#!/usr/bin/env bash
# ci-build.sh <full-40-char-sha> [--no-mac] [--mac-arch arm64|x64] [--no-wait] [--post-ci-gate <official-version>]
#
# Dispatches the fork's CI from overhedge/ci for one commit: ONE run of "Overhedge server deb +
# mac app" (overhedge-server-deb.yml), which qualifies the orcad template once and builds the deb
# (+ AppImage) and, unless --no-mac, the mac app (overhedge-mac-app.yml as a called workflow) in
# parallel. Waits for the run and prints KEY=value lines:
#   DEB_RUN DEB_RESULT DEB_ARTIFACT MAC_RUN MAC_RESULT MAC_ARTIFACT   (MAC_RUN = DEB_RUN)
# --post-ci-gate <ver>: as soon as the deb artifact is uploaded (before the AppImage, while the mac
#   job usually still runs), runs fetch-and-verify.sh <run> <ver> and gate-post-ci.sh <deb> <ver>
#   in the background, waits for both the run and the gate, and adds GATE_POSTCI=pass|fail|not-run
#   and GATE_POSTCI_LOG=<file>. The AppImage and the mac zip still need
#   fetch-and-verify.sh <run> <ver> --mac-run <run> afterwards (the deb is not downloaded again).
# Also writes the lines to ~/overhedge-build/state/ci-<sha10>.env.
# Exit 0 when the deb job succeeded (the mac result and the gate are reported, not gating), 1 otherwise.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
. "$here/lib.sh"
sha=${1:-}; shift || true
mac=1; arch=arm64; wait=1; gate_ver=""
while [ $# -gt 0 ]; do
  case "$1" in
    --no-mac) mac=0 ;;
    --mac-arch) arch=$2; shift ;;
    --no-wait) wait=0 ;;
    --post-ci-gate) gate_ver=$2; shift ;;
    *) echo "unknown arg $1" >&2; exit 2 ;;
  esac
  shift
done
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "usage: ci-build.sh <full 40-char sha> [--no-mac] [--mac-arch arm64|x64] [--no-wait] [--post-ci-gate <ver>]" >&2; exit 2; }
R=$OVH_FORK_REPO
WF=overhedge-server-deb.yml
mkdir -p "$OVH_STATE" "$OVH_LOGS"

dispatch() { # <workflow> <extra -f args...> ; prints run id
  local wf=$1 since
  shift
  # 30 s of slack for clock skew; the title (run-name) must also name this sha.
  since=$(date -u -d '-30 sec' +%Y-%m-%dT%H:%M:%SZ)
  gh workflow run "$wf" -R "$R" --ref "$OVH_CI_BRANCH" -f ref="$sha" "$@" >&2 || { echo "dispatching $wf failed" >&2; return 1; }
  ovh_find_dispatched_run "$wf" "$since" "$sha" && return 0
  # Do not dispatch again: the run may exist and show up later.
  echo "dispatched $wf for $sha but GitHub did not list the run within ~10 minutes; look at https://github.com/$R/actions/workflows/$wf before dispatching again" >&2
  return 1
}
# Product artifacts only (the run also uploads orcad-* build intermediates).
artifacts_of() { gh api "repos/$R/actions/runs/$1/artifacts" --jq "[.artifacts[].name | select($2)] | join(\",\")"; }
# job_state <run> <job name>: "<status> <conclusion>" of the latest attempt, or "missing".
job_state() {
  gh api "repos/$R/actions/runs/$1/jobs?filter=latest&per_page=100" \
    --jq "[.jobs[] | select(.name == \"$2\")] | first | if . == null then \"missing\" else \"\(.status) \(.conclusion // \"\")\" end" 2>/dev/null || echo "unknown"
}
run_status() { gh run view "$1" -R "$R" --json status --jq .status 2>/dev/null || echo unknown; }

run=$(dispatch "$WF" -f mac="$([ "$mac" = 1 ] && echo true || echo false)" -f mac_arch="$arch")
log "CI run $run (deb$([ "$mac" = 1 ] && echo " + mac $arch")): https://github.com/$R/actions/runs/$run"
[ "$wait" = 1 ] || { printf 'DEB_RUN=%s\nMAC_RUN=%s\n' "$run" "$([ "$mac" = 1 ] && echo "$run")"; exit 0; }

# Wait for the deb artifact (uploaded ~1.5 min before the deb job ends: the AppImage is packaged
# after it) and start the post-CI gate right away, while the mac job may still be running.
gate_pid=""; gate_log=""; gate_res=not-run; deb_ready=""
deadline=$(( $(date +%s) + 4 * 3600 ))
while :; do
  [ -z "$(artifacts_of "$run" 'startswith("orca-ide_")' 2>/dev/null)" ] || { deb_ready=1; break; }
  case "$(job_state "$run" deb)" in completed*) break ;; esac
  if [ "$(run_status "$run")" = completed ] || [ "$(date +%s)" -gt "$deadline" ]; then break; fi
  sleep 30
done
if [ -n "$deb_ready" ]; then log "deb artifact: ready"; else log "deb artifact: missing (deb job $(job_state "$run" deb))"; fi
if [ -n "$gate_ver" ] && [ -n "$deb_ready" ]; then
  gate_log=$OVH_LOGS/ci-build-postci-${sha:0:10}-$(ovh_ts).log
  (
    set +e
    out=$("$here/fetch-and-verify.sh" "$run" "$gate_ver" 2>&1); rc=$?
    printf '%s\n' "$out"
    [ $rc = 0 ] || { echo "fetch-and-verify.sh failed ($rc); post-CI gate not run"; exit 1; }
    deb=$(sed -n 's/^DEB=//p' <<<"$out" | tail -1)
    "$here/gate-post-ci.sh" "$(basename "$deb")" "$gate_ver"
  ) > "$gate_log" 2>&1 &
  gate_pid=$!
  log "post-CI gate started in the background (log $gate_log)"
fi

gh run watch "$run" -R "$R" --interval 60 --exit-status > /dev/null 2>&1 || true
deb_result=$(job_state "$run" deb | awk '{print $2}')
log "deb job: ${deb_result:-not run}"
mac_result=""; mac_art=""
if [ "$mac" = 1 ]; then
  mac_result=$(job_state "$run" "mac / mac" | awk '{print $2}')
  mac_art=$(artifacts_of "$run" 'startswith("Orca-") and contains("-mac-")')
fi
deb_art=$(artifacts_of "$run" 'startswith("orca-ide_")')
if [ -n "$gate_pid" ]; then
  if wait "$gate_pid"; then gate_res=pass; else gate_res=fail; fi
  log "post-CI gate: $gate_res"
fi
out=$(printf 'SHA=%s\nDEB_RUN=%s\nDEB_RESULT=%s\nDEB_ARTIFACT=%s\nMAC_RUN=%s\nMAC_RESULT=%s\nMAC_ARTIFACT=%s\n' \
  "$sha" "$run" "$deb_result" "$deb_art" "$([ "$mac" = 1 ] && echo "$run")" "$mac_result" "$mac_art")
[ -z "$gate_ver" ] || out+=$(printf '\nGATE_POSTCI=%s\nGATE_POSTCI_LOG=%s' "$gate_res" "$gate_log")
echo "$out" | tee "$OVH_STATE/ci-${sha:0:10}.env"
[ "$deb_result" = success ]
