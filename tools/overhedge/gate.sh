#!/usr/bin/env bash
# gate.sh <sha|branch> [--base <ref>] [--auto] [--no-visual] [--no-carry]   pre-merge / pre-release gate
# gate.sh --accept-visual <sha> --by <who> [--allow-flagged <why>] [--allow-failed <why>]
# gate.sh --status <sha|branch>
#
# Runs on orca-ide (never on a Mac), in a node:24 Docker container, against a dedicated clone
# ~/overhedge-build/gate/src checked out at exactly <sha>:
#   install (frozen lockfile) · RPC params catalog up to date · pnpm tc · pnpm lint
#   (ORCA_CODE_QUALITY_BASE = the base, below) · vitest on every fork test file (test files that
#   differ from upstream v<version>) · pnpm run build:mobile-web · oxfmt --check on files changed
#   since the base · component-fixture screenshots of every fork fixture (ids under overhedge/,
#   files under an overhedge/ folder, and every *.fixture.tsx the fork adds or changes against
#   upstream v<version>, e.g. native-chat/...), light + dark, scale 2 · visual diff against the baseline
#   (~/overhedge-build/visual-baseline): pixel diff, blank / tiny / size-jump renders, panels whose
#   content touches their border (no padding).
# Base: --base, else the merge base with origin/overhedge/main; when <sha> is already on
# overhedge/main, the previous release tag (v*-overhedge.*) before it; for a port commit (its
# package.json version differs from overhedge/main's) the upstream tag v<version>, like checks.sh.
# Visual tolerance: an image counts as changed when more than GATE_VISUAL_TOLERANCE of its pixels
# differ (default 0.0002 = 0.02%). --auto (the nightly automation) uses GATE_AUTO_VISUAL_TOLERANCE
# (default 0.003 = 0.3%) instead; both can be set in update.conf. Smaller diffs pass as "minor".
# Output: ~/overhedge-build/gate/runs/<sha>/ (results.env, <step>.log, shots/, visual/index.html =
# the contact sheet) and the record state/gate/<sha>/premerge.env (RESULT=pass|fail) that
# release.sh requires together with gate-post-ci.sh's postci.env.
# Any visual change, new or removed screenshot fails the gate until someone looks at the contact
# sheet and approves it:  gate.sh --accept-visual <sha> --by <name>
# That copies the run's screenshots into the baseline (the old one is kept under
# visual-baseline-history/) and marks the gate passed for that sha. Renders flagged as broken
# (blank, tiny, size jump, new edge-tight panel) are refused unless --allow-flagged "<why>" (logged).
# A run where another step failed cannot be accepted, unless --allow-failed "<why>" (logged): that
# only updates the baseline (e.g. to seed it); the gate stays failed for that sha.
# Same tree: when a commit with exactly this commit's tree (git rev-parse <sha>^{tree}) already
# passed, e.g. the release's merge commit after its candidate, the pass is carried over instead of
# re-running ("carried from <sha>, same tree" in the record; CARRIED_FROM=). --no-carry re-runs.
# Exit 0 pass, 1 fail, 2 usage.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
. "$here/lib.sh"
usage() { sed -n '2,34p' "$0"; exit 2; }
ovh_load_conf
G=$OVH_HOME/gate; SRC=$G/src; M=$OVH_MAIN_BRANCH
STEPS="install rpc_catalog tc lint tests mobile_web fmt shots visual"

mode=run; target=""; base=""; visual=1; by=""; flagged=""; allow_failed=""; auto=0; carry=1
while [ $# -gt 0 ]; do
  case "$1" in
    --accept-visual) mode=accept; target=${2:-}; shift ;;
    --status) mode=status; target=${2:-}; shift ;;
    --base) base=${2:-}; shift ;;
    --no-visual) visual=0 ;;
    --no-carry) carry=0 ;;
    --auto) auto=1 ;;
    --by) by=${2:-}; shift ;;
    --allow-flagged) flagged=${2:-}; shift ;;
    --allow-failed) allow_failed=${2:-}; shift ;;
    -h|--help) usage ;;
    -*) echo "unknown arg $1" >&2; exit 2 ;;
    *) [ -z "$target" ] || usage; target=$1 ;;
  esac
  shift
done
[ -n "$target" ] || usage

sync_src() {
  mkdir -p "$G"
  if [ ! -d "$SRC/.git" ]; then
    git clone -q --reference "$OVH_HOME/fork" "https://github.com/$OVH_FORK_REPO" "$SRC" || return 1
    git -C "$SRC" remote add upstream "https://github.com/$OVH_UPSTREAM_REPO" 2>/dev/null
  fi
  git -C "$SRC" fetch -q --prune origin && git -C "$SRC" fetch -q origin "+refs/tags/v*:refs/tags/v*"
}
resolve() { # <sha|branch> -> full sha (a full sha is taken as is when the clone is unavailable)
  git -C "$SRC" rev-parse -q --verify "origin/$1^{commit}" 2>/dev/null \
    || git -C "$SRC" rev-parse -q --verify "$1^{commit}" 2>/dev/null \
    || { [[ "$1" =~ ^[0-9a-f]{40}$ ]] && [ ! -d "$SRC/.git" ] && echo "$1"; }
}

if [ "$mode" = status ]; then
  sync_src >/dev/null 2>&1
  sha=$(resolve "$target") || sha=$target
  for s in premerge postci; do
    f=$OVH_GATE_DIR/$sha/$s.env
    if [ -f "$f" ]; then echo "== $s"; cat "$f"; else echo "== $s: no record"; fi
  done
  ovh_gate_check "$sha" && echo "GATE OK for $sha"
  exit $?
fi

mkdir -p "$G" "$OVH_GATE_DIR"

# Same-tree carry first: it only writes a record (no Docker), so it must not wait for, or be
# refused by, a gate run holding the Docker lock below (build 55's merge commit was). It resolves
# the commit in the automation's clone and takes only a short records lock.
if [ "$mode" = run ] && [ "$carry" = 1 ] && [ -d "$OVH_HOME/fork/.git" ]; then
  F=$OVH_HOME/fork
  git -C "$F" fetch -q --prune origin 2>/dev/null
  csha=$(git -C "$F" rev-parse -q --verify "origin/$target^{commit}" 2>/dev/null \
    || git -C "$F" rev-parse -q --verify "$target^{commit}" 2>/dev/null) || csha=""
  if [ -n "$csha" ]; then
    exec 8>"$OVH_GATE_DIR/.records.lock"
    if flock -w 30 8 && from=$(ovh_gate_carry "$F" "$csha"); then
      log "gate $csha: same tree as $from, which passed; record carried over (--no-carry re-runs)"
      echo "GATE PASS (pre-merge) $csha: carried from $from, same tree"
      exit 0
    fi
    exec 8>&-
  fi
fi

exec 9>"$G.lock"
flock -n 9 || { echo "another gate.sh is running (lock $G.lock)" >&2; exit 1; }

if [ "$mode" = accept ]; then
  [ -n "$by" ] || { echo "--accept-visual needs --by <who approves>" >&2; exit 2; }
  sync_src >/dev/null 2>&1
  sha=$(resolve "$target") || { echo "unknown commit $target" >&2; exit 2; }
  RUN=$G/runs/$sha
  [ -f "$RUN/results.env" ] || { echo "no gate run for $sha; run gate.sh $sha first" >&2; exit 1; }
  red=""
  for s in $STEPS; do
    [ "$s" = visual ] && continue
    v=$(sed -n "s/^$s=//p" "$RUN/results.env")
    [ "$v" = 0 ] || red="$red $s=${v:-missing}"
  done
  red=${red# }
  if [ -n "$red" ]; then
    case "$red" in *shots=*) echo "refused: the screenshots step did not pass ($red)" >&2; exit 1 ;; esac
    if [ -z "$allow_failed" ]; then
      echo "refused: other steps failed in the run for $sha ($red); only a run whose other checks all passed can be accepted (or --allow-failed \"<why>\" to update the baseline only)" >&2
      exit 1
    fi
    ovh_gate_override_log "$sha" "$by" "$allow_failed" "accept-visual although $red"
  fi
  [ -f "$RUN/visual/report.json" ] || { echo "refused: no visual report in $RUN/visual" >&2; exit 1; }
  read -r anomalies tight < <(node -e 'const s=require(process.argv[1]).summary;console.log(s.anomalies,s.edge_tight_new)' "$RUN/visual/report.json" 2>/dev/null \
    || python3 -c 'import json,sys;s=json.load(open(sys.argv[1]))["summary"];print(s["anomalies"],s["edge_tight_new"])' "$RUN/visual/report.json")
  if [ "${anomalies:-1}" != 0 ] || [ "${tight:-1}" != 0 ]; then
    if [ -z "$flagged" ]; then
      echo "refused: the run has $anomalies broken-looking render(s) and $tight new edge-tight panel(s) (see $RUN/visual/index.html); fix them, or pass --allow-flagged \"<why>\" to accept anyway" >&2
      exit 1
    fi
    ovh_gate_override_log "$sha" "$by" "$flagged" "accept-visual with $anomalies anomalies, $tight edge-tight"
  fi
  B=$OVH_VISUAL_BASELINE; H=$OVH_HOME/visual-baseline-history
  if [ -d "$B" ] && [ -n "$(ls -A "$B" 2>/dev/null)" ]; then
    mkdir -p "$H"; mv "$B" "$H/$(ovh_ts)-$(sed -n 's/^SHA=//p' "$B/BASELINE.txt" 2>/dev/null | cut -c1-10)"
  fi
  mkdir -p "$B"
  cp "$RUN"/shots/*.png "$B/"
  { echo "SHA=$sha"; echo "ACCEPTED_BY=$by"; echo "TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)"; echo "IMAGES=$(find "$B" -name '*.png' | wc -l)"; [ -z "$flagged" ] || echo "ALLOW_FLAGGED=$flagged"; } > "$B/BASELINE.txt"
  printf '%s\t%s\tby=%s\timages=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$sha" "$by" "$(find "$B" -name '*.png' | wc -l)" >> "$OVH_GATE_DIR/accepts.log"
  if [ -n "$red" ]; then
    ovh_gate_record "$sha" premerge fail "FAILED=$red" "VISUAL=accepted" "ACCEPTED_BY=$by" "RUN=$RUN" \
      "CONTACT_SHEET=$RUN/visual/index.html" "BASE=$(ovh_gate_get "$sha" premerge BASE)"
    echo "baseline updated: $(find "$B" -name '*.png' | wc -l) screenshots from $sha (by $by); pre-merge gate stays FAIL for $sha ($red)"
    exit 0
  fi
  ovh_gate_record "$sha" premerge pass "VISUAL=accepted" "ACCEPTED_BY=$by" "RUN=$RUN" \
    "CONTACT_SHEET=$RUN/visual/index.html" "BASE=$(ovh_gate_get "$sha" premerge BASE)"
  echo "accepted: baseline now has $(find "$B" -name '*.png' | wc -l) screenshots from $sha (by $by); pre-merge gate PASS for $sha"
  exit 0
fi

# ---- run
command -v docker >/dev/null || { echo "docker is required (run gate.sh on orca-ide, not on a Mac)" >&2; exit 2; }
sync_src || { echo "could not sync $SRC" >&2; exit 1; }
sha=$(resolve "$target") || { echo "unknown commit $target" >&2; exit 2; }
tree=$(git -C "$SRC" rev-parse "$sha^{tree}")
if [ "$carry" = 1 ] && from=$(ovh_gate_carry "$SRC" "$sha"); then
  log "gate $sha: same tree as $from, which passed; record carried over (--no-carry re-runs)"
  echo "GATE PASS (pre-merge) $sha: carried from $from, same tree"
  exit 0
fi
ver=$(git -C "$SRC" show "$sha:package.json" | sed -nE 's/^  "version": "([^"]+)".*/\1/p' | head -1)
git -C "$SRC" rev-parse -q --verify "refs/tags/v$ver" >/dev/null || git -C "$SRC" fetch -q upstream "refs/tags/v$ver:refs/tags/v$ver" \
  || { echo "cannot fetch upstream tag v$ver" >&2; exit 1; }
if [ -z "$base" ]; then
  base=$(git -C "$SRC" merge-base "$sha" "origin/$M")
  main_ver=$(git -C "$SRC" show "origin/$M:package.json" | sed -nE 's/^  "version": "([^"]+)".*/\1/p' | head -1)
  if [ "$ver" != "$main_ver" ]; then
    base=$(git -C "$SRC" rev-parse "v$ver^{commit}")   # a port: the patch against its upstream tag
  elif [ "$base" = "$sha" ]; then
    prev=$(git -C "$SRC" describe --tags --abbrev=0 --match 'v*-overhedge.*' "$sha^" 2>/dev/null)
    base=$(git -C "$SRC" rev-parse "${prev:-v$ver}^{commit}")
  fi
else
  base=$(git -C "$SRC" rev-parse -q --verify "$base^{commit}") || { echo "unknown base" >&2; exit 2; }
fi
if [ "$auto" = 1 ]; then tol=${GATE_AUTO_VISUAL_TOLERANCE:-0.003}; else tol=${GATE_VISUAL_TOLERANCE:-0.0002}; fi
RUN=$G/runs/$sha
[ -d "$RUN" ] && docker run --rm -v "$RUN":/x ubuntu:24.04 sh -c 'rm -rf /x/* /x/.[!.]*' >/dev/null 2>&1
rm -rf "$RUN"; mkdir -p "$RUN" "$OVH_VISUAL_BASELINE"
git -C "$SRC" diff --name-only --diff-filter=AMR "v$ver" "$sha" -- src config packages 2>/dev/null \
  | grep -E '\.test\.(ts|tsx)$' > "$RUN/tests.txt"
git -C "$SRC" diff --name-only --diff-filter=AMR "$base" "$sha" -- src | grep -E '\.(ts|tsx|json)$' > "$RUN/fmt.txt"
# Fixtures to shoot besides overhedge/**: the fork's own fixture files outside those folders.
git -C "$SRC" diff --name-only --diff-filter=AMR "v$ver" "$sha" -- src | grep -E '\.fixture\.tsx$' > "$RUN/fixture-files.txt"
if ! git -C "$SRC" checkout -q -f --detach "$sha" || ! git -C "$SRC" clean -q -ffdx -e node_modules; then
  echo "checkout of $sha failed (root-owned files? see $SRC)" >&2; exit 1
fi
{
  echo "SHA=$sha"; echo "BASE=$base"; echo "UPSTREAM=v$ver"
  echo "SUBJECT=$(git -C "$SRC" log -1 --format=%s "$sha")"
  echo "TEST_FILES=$(grep -c . "$RUN/tests.txt")"; echo "FMT_FILES=$(grep -c . "$RUN/fmt.txt")"; echo "FIXTURE_FILES=$(grep -c . "$RUN/fixture-files.txt")"
  echo "BASELINE=$(sed -n 's/^SHA=//p' "$OVH_VISUAL_BASELINE/BASELINE.txt" 2>/dev/null)"
} > "$RUN/meta.env"
log "gate $sha (base ${base:0:10}, upstream v$ver, $(grep -c . "$RUN/tests.txt") fork test files, $(grep -c . "$RUN/fmt.txt") changed files)"
start=$(date +%s)
where=$(ovh_gate_where)
[ "$where" != none ] || { echo "gate host $GATE_REMOTE unreachable (GATE_REMOTE_FALLBACK=$GATE_REMOTE_FALLBACK)" >&2; exit 1; }
if [ "$where" = remote ]; then gate_host=${GATE_REMOTE#*@}; else gate_host=$(hostname); fi
echo "GATE_HOST=$gate_host" >> "$RUN/meta.env"
if [ "$where" = remote ]; then
  # Same container on the gate host (UPDATE-RUNBOOK 4.6.2): its own clone of the public fork,
  # this tooling and the baseline copied in, the run dir copied back. Nothing secret goes there.
  RH=$(ovh_gate_remote_dir); RR=$RH/gate/runs/$sha
  log "gate container on $GATE_REMOTE:$RH (cpus $GATE_REMOTE_CPUS, cores ${GATE_REMOTE_CPUSET:-any}, memory $GATE_REMOTE_MEMORY, cgroup $GATE_REMOTE_CGROUP)"
  rfail() { echo "could not prepare the gate on $GATE_REMOTE: $1" >&2; exit 1; }
  ovh_remote_sync_scripts "$here" || rfail "copy the scripts"
  { ovh_rssh "mkdir -p '$RH/visual-baseline'" && ovh_rsync --delete "$OVH_VISUAL_BASELINE/" "$GATE_REMOTE:$RH/visual-baseline/"; } \
    || rfail "copy the visual baseline"
  ovh_rssh bash -s -- "$RH" "$sha" "$base" "https://github.com/$OVH_FORK_REPO" "https://github.com/$OVH_UPSTREAM_REPO" <<'EOF' || rfail "check out $sha"
set -u
RH=$1 sha=$2 base=$3 fork=$4 up=$5 S=$1/gate/src R=$1/gate/runs/$2
mkdir -p "$RH/gate/runs" "$RH/cache/pnpm-store" "$RH/cache/ms-playwright"
# Older run dirs (the container wrote them as root before handing them back): keep the last 5.
ls -1dt "$RH"/gate/runs/*/ 2>/dev/null | tail -n +6 | while read -r d; do
  docker run --rm -v "$d":/x ubuntu:24.04 sh -c 'rm -rf /x/* /x/.[!.]*' >/dev/null 2>&1; rm -rf "$d"; done
[ -d "$S/.git" ] || git clone -q "$fork" "$S" || exit 1
git -C "$S" fetch -q --prune origin || exit 1
git -C "$S" cat-file -e "$sha^{commit}" 2>/dev/null || git -C "$S" fetch -q origin "$sha" || exit 1
git -C "$S" cat-file -e "$base^{commit}" 2>/dev/null || git -C "$S" fetch -q origin "$base" 2>/dev/null \
  || git -C "$S" fetch -q "$up" "$base" || exit 1
docker run --rm -v "$S":/w ubuntu:24.04 chown -R "$(id -u):$(id -g)" /w >/dev/null 2>&1
# .pnpm-store: pnpm keeps its store inside the checkout here (same filesystem as node_modules).
git -C "$S" checkout -q -f --detach "$sha" && git -C "$S" clean -q -ffdx -e node_modules -e .pnpm-store || exit 1
[ -d "$R" ] && docker run --rm -v "$R":/x ubuntu:24.04 sh -c 'rm -rf /x/* /x/.[!.]*' >/dev/null 2>&1
rm -rf "$R"; mkdir -p "$R"
EOF
  ovh_rsync "$RUN/tests.txt" "$RUN/fmt.txt" "$RUN/fixture-files.txt" "$RUN/meta.env" "$GATE_REMOTE:$RR/" || rfail "copy the run inputs"
  ovh_gate_wait_for_host
  ovh_rssh bash -s -- "$RH" "$sha" "$base" "$visual" "$tol" "$GATE_REMOTE_CPUS" "$GATE_REMOTE_MEMORY" "$GATE_REMOTE_CGROUP" "${GATE_REMOTE_CPUSET:-none}" <<'EOF'
RH=$1 sha=$2 base=$3 visual=$4 tol=$5 cpus=$6 mem=$7 cg=$8 cpuset=$9
pin=(); [ "$cpuset" = none ] || pin=(--cpuset-cpus "$cpuset")
docker rm -f "ovh-gate-${sha:0:10}" >/dev/null 2>&1
docker run --rm --name "ovh-gate-${sha:0:10}" --cpus "$cpus" "${pin[@]}" --memory "$mem" --cgroup-parent "$cg" \
  -v "$RH/gate/src":/w -v "$RH/gate/runs/$sha":/run-gate -v "$RH/scripts":/gate-tools:ro \
  -v "$RH/visual-baseline":/baseline:ro \
  -v "$RH/cache/pnpm-store":/root/.local/share/pnpm/store -v "$RH/cache/ms-playwright":/root/.cache/ms-playwright \
  -e ORCA_CODE_QUALITY_BASE="$base" -e GATE_SHA="$sha" -e GATE_VISUAL="$visual" -e GATE_VISUAL_TOLERANCE="$tol" \
  -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" -w /w node:24 bash /gate-tools/gate-inside.sh 2> "$RH/gate/runs/$sha/gate.log"
EOF
  ovh_rsync --exclude meta.env "$GATE_REMOTE:$RH/gate/runs/$sha/" "$RUN/" || echo "could not copy the run dir back from $GATE_REMOTE" >&2
else
docker rm -f "ovh-gate-${sha:0:10}" >/dev/null 2>&1
docker run --rm --name "ovh-gate-${sha:0:10}" --cpus "${GATE_CPUS:-4}" \
  -v "$SRC":/w -v "$OVH_HOME/fork":"$OVH_HOME/fork":ro -v "$RUN":/run-gate -v "$here":/gate-tools:ro \
  -v "$OVH_VISUAL_BASELINE":/baseline:ro \
  -v oh-pnpm-store:/root/.local/share/pnpm/store -v oh-pw-cache:/root/.cache/ms-playwright \
  -e ORCA_CODE_QUALITY_BASE="$base" -e GATE_SHA="$sha" -e GATE_VISUAL="$visual" -e GATE_VISUAL_TOLERANCE="$tol" \
  -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" -w /w node:24 bash /gate-tools/gate-inside.sh 2> "$RUN/gate.log"
fi
mins=$(( ($(date +%s) - start) / 60 ))

failed=""
echo "== gate $sha (${mins} min)"
for s in $STEPS; do
  v=$(sed -n "s/^$s=//p" "$RUN/results.env" 2>/dev/null)
  if [ "$v" = 0 ]; then st=PASS; else st=FAIL; failed="$failed $s"; fi
  [ "$v" = skipped ] && st=SKIP
  printf '%-5s %-12s %s\n' "$st" "$s" "${v:+(exit $v)}"
  if [ "$st" = FAIL ] && [ "$s" != visual ] && [ -f "$RUN/$s.log" ]; then
    sed 's/\x1b\[[0-9;]*m//g' "$RUN/$s.log" | grep -E 'error|Error|FAIL|✗|×|::error|refus' | head -12 | sed 's/^/        /'
    sed 's/\x1b\[[0-9;]*m//g' "$RUN/$s.log" | tail -3 | sed 's/^/        /'
  fi
done
[ -f "$RUN/visual.log" ] && grep -vE '^CONTACT_SHEET=' "$RUN/visual.log" | head -40
sheet=""
[ -f "$RUN/visual/index.html" ] && sheet=$RUN/visual/index.html && echo "CONTACT_SHEET=$sheet"
failed=${failed# }
if [ -z "$failed" ]; then
  minor=$(sed -nE 's/^VISUAL .* minor=([0-9]+).*/\1/p' "$RUN/visual.log" 2>/dev/null)
  vis=unchanged; [ "${minor:-0}" = 0 ] || vis="within-tolerance($minor minor, tolerance $tol)"
  ovh_gate_record "$sha" premerge pass "TREE=$tree" "BASE=$base" "RUN=$RUN" "CONTACT_SHEET=$sheet" "VISUAL=$vis" "TOLERANCE=$tol" "AUTO=$auto" "MINUTES=$mins"
  echo "GATE PASS (pre-merge) $sha"
  exit 0
fi
ovh_gate_record "$sha" premerge fail "TREE=$tree" "FAILED=$failed" "BASE=$base" "RUN=$RUN" "CONTACT_SHEET=$sheet" "TOLERANCE=$tol" "AUTO=$auto" "MINUTES=$mins"
echo "GATE FAIL (pre-merge) $sha: $failed"
if [ "$failed" = visual ]; then
  echo "Only the visual step failed. Look at $sheet; if every change is intended:"
  echo "  $here/gate.sh --accept-visual $sha --by <your name>"
fi
exit 1
