# shellcheck shell=bash
# Shared helpers for the overhedge update tooling. Sourced, not executed.
# Paths can be overridden from the environment (tests use a scratch OVH_HOME).

OVH_HOME=${OVH_HOME:-$HOME/overhedge-build}
OVH_SCRIPTS=${OVH_SCRIPTS:-$OVH_HOME/scripts}
OVH_ARTIFACTS=${OVH_ARTIFACTS:-$OVH_HOME/artifacts}
OVH_LOGS=${OVH_LOGS:-$OVH_HOME/logs}
OVH_STATE=${OVH_STATE:-$OVH_HOME/state}
OVH_CONF=${OVH_CONF:-$OVH_HOME/update.conf}
OVH_UPDATE_LOG=${OVH_UPDATE_LOG:-$OVH_HOME/update-log.md}
OVH_FORK_REPO=${OVH_FORK_REPO:-ferbiy/orca-overhedge}
OVH_UPSTREAM_REPO=${OVH_UPSTREAM_REPO:-stablyai/orca}
OVH_SERVICE=${OVH_SERVICE:-orca-serve}
OVH_PORT=${OVH_PORT:-6768}
OVH_PKG=${OVH_PKG:-orca-ide}
# Branch layout (see UPDATE-RUNBOOK.md section 1). The permanent branch cannot be called plain
# `overhedge`: git refuses a ref `overhedge` next to refs under `overhedge/` (overhedge/ci).
OVH_MAIN_BRANCH=${OVH_MAIN_BRANCH:-overhedge/main}   # the patched Orca; default branch; releases
OVH_CI_BRANCH=${OVH_CI_BRANCH:-overhedge/ci}         # workflows + this tooling
OVH_PORT_TAG_PREFIX=overhedge-port/v                  # overhedge-port/v1.4.278 = the port's head

# Defaults; update.conf overrides them.
DEPLOY_POLICY=${DEPLOY_POLICY:-confirm}      # confirm | night-idle | always | off
DEPLOY_WINDOW_START=${DEPLOY_WINDOW_START:-02:00}
DEPLOY_WINDOW_END=${DEPLOY_WINDOW_END:-06:00}
DEPLOY_TZ=${DEPLOY_TZ:-Europe/Berlin}
DEPLOY_RETRY_MINUTES=${DEPLOY_RETRY_MINUTES:-15}
KEEP_BUILDS=${KEEP_BUILDS:-3}
KEEP_BACKUPS=${KEEP_BACKUPS:-3}
KEEP_PORT_TREES=${KEEP_PORT_TREES:-2}
MIN_FREE_GB=${MIN_FREE_GB:-60}
NOTIFY_CMD=${NOTIFY_CMD:-}
CLAUDE_CONFIG_DIR_FOR_UPDATES=${CLAUDE_CONFIG_DIR_FOR_UPDATES:-$HOME/.claude-team}
CLAUDE_MODEL=${CLAUDE_MODEL:-opus}
CLAUDE_MAX_HOURS=${CLAUDE_MAX_HOURS:-10}

ovh_load_conf() {
  # shellcheck disable=SC1090
  [ -f "$OVH_CONF" ] && . "$OVH_CONF"
  return 0
}

ovh_ts() { date +%Y%m%d-%H%M%S; }

# ovh_read_env <file> <KEY>...: sets each listed KEY from "KEY=value" lines of <file> without
# sourcing it (the file is written by an agent: a value with spaces, quotes or $(...) must neither
# break the caller nor run). A value may be bare, "double-" or 'single-quoted'; a bare value loses
# a trailing " # comment" (except REASON, which is free text). Unlisted keys, blank lines and
# "#" lines are ignored; a key that appears twice keeps its last value. Missing file: no change.
ovh_read_env() {
  local file=$1 line key val want
  shift
  [ -f "$file" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line%$'\r'}
    [[ "$line" =~ ^[[:space:]]*([A-Z_][A-Z0-9_]*)=(.*)$ ]] || continue
    key=${BASH_REMATCH[1]}; val=${BASH_REMATCH[2]}
    for want in "$@"; do
      [ "$want" = "$key" ] || continue
      if [[ "$val" =~ ^\"(.*)\"[[:space:]]*$ ]] || [[ "$val" =~ ^\'(.*)\'[[:space:]]*$ ]]; then
        val=${BASH_REMATCH[1]}
      elif [ "$key" != REASON ]; then
        val=$(sed -E 's/[[:space:]]+#.*$//; s/[[:space:]]+$//' <<<"$val")
      fi
      printf -v "$key" '%s' "$val"
    done
  done < "$file"
}
ovh_now() { date '+%Y-%m-%d %H:%M:%S %Z'; }

# Strip anything that looks like an email, a bearer/API token or a pairing code.
ovh_redact() {
  sed -E \
    -e 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/<email>/g' \
    -e 's/(gh[opsu]_|github_pat_)[A-Za-z0-9_]+/<token>/g' \
    -e 's/sk-ant-[A-Za-z0-9_-]+/<token>/g' \
    -e 's/([Tt]oken|[Aa]uthorization|[Bb]earer|password|secret)([" :=]+)[^ ",}]+/\1\2<redacted>/g' \
    -e 's#orca://pair\?[^ "]+#orca://pair?<redacted>#g'
}

# log <msg...>: timestamped line to stderr and, when OVH_LOG_FILE is set, to that file.
log() {
  local line
  line="[$(date '+%F %T')] $*"
  line=$(printf '%s\n' "$line" | ovh_redact)
  printf '%s\n' "$line" >&2
  if [ -n "${OVH_LOG_FILE:-}" ]; then printf '%s\n' "$line" >> "$OVH_LOG_FILE"; fi
}
die() { log "ERROR: $*"; exit "${OVH_DIE_CODE:-1}"; }

# Append a markdown block (stdin) to the human update log.
ovh_update_log() {
  mkdir -p "$(dirname "$OVH_UPDATE_LOG")"
  { ovh_redact; echo; } >> "$OVH_UPDATE_LOG"
}

# notify <subject> : body on stdin. Runs NOTIFY_CMD (subject as $1, body on stdin) if configured.
ovh_notify() {
  local subject=$1 body
  body=$(ovh_redact)
  if [ -n "${NOTIFY_CMD:-}" ]; then
    printf '%s\n' "$body" | timeout 60 bash -c "$NOTIFY_CMD" notify "$subject" >/dev/null 2>&1 \
      || log "notify command failed (ignored)"
  fi
  return 0
}

ovh_free_gb() { df -P -BG "${1:-$OVH_HOME}" | awk 'NR==2 {gsub("G","",$4); print $4}'; }

# Version helpers. 1.4.273 -> release id 273; anything not 1.4.x keeps the full version.
ovh_release_id() {
  case "$1" in
    1.4.*) echo "${1##*.}" ;;
    *) echo "$1" ;;
  esac
}
ovh_installed_version() { dpkg-query -W -f='${Version}' "$OVH_PKG" 2>/dev/null || true; }
# 1.4.273+overhedge.18.ge5c6fe334d -> 1.4.273
ovh_base_version() { echo "${1%%+*}"; }

# Port and release names. Port branch (transient, deleted once the port tag exists):
# <prefix>/port-<id>; port tag: overhedge-port/v<ver>; release tag: v<ver>-overhedge.<n>, where
# <n> is the deb's build number (+overhedge.<n>. in its version).
ovh_port_tag() { echo "${OVH_PORT_TAG_PREFIX}$1"; }
ovh_release_tag() { echo "v$1-overhedge.$2"; }
# ovh_fetch_port_tags <clone>: origin's overhedge-port/* tags (they may point outside the fetched
# branches, so tag auto-following does not cover them).
ovh_fetch_port_tags() {
  git -C "$1" fetch -q origin "+refs/tags/${OVH_PORT_TAG_PREFIX%v}*:refs/tags/${OVH_PORT_TAG_PREFIX%v}*"
}
# ovh_port_versions <clone>: versions with a port tag, oldest first (needs ovh_fetch_port_tags).
ovh_port_versions() {
  git -C "$1" tag -l "${OVH_PORT_TAG_PREFIX}*" | sed "s#^${OVH_PORT_TAG_PREFIX}##" | sort -V
}

# Hosts to deploy to: "<name> <ssh-target|local> <transfer>" per line from hosts.conf
# (comments and blank lines skipped). Without the file: this host only.
OVH_HOSTS_CONF=${OVH_HOSTS_CONF:-$OVH_HOME/hosts.conf}
# Hosts this automation never deploys to, whatever hosts.conf says: their owners deploy them.
# team-server: the workflow chat deploys it after a Slack announcement to the developers
# (per-user orca-runtime.service units, not orca-serve). Space-separated names.
OVH_NEVER_DEPLOY_HOSTS=${OVH_NEVER_DEPLOY_HOSTS:-team-server}
ovh_never_deploy() { case " $OVH_NEVER_DEPLOY_HOSTS " in *" $1 "*) return 0 ;; esac; return 1; }
ovh_hosts() {
  local name rest
  if [ -f "$OVH_HOSTS_CONF" ]; then
    sed -e 's/#.*//' -e '/^[[:space:]]*$/d' "$OVH_HOSTS_CONF" | while read -r name rest; do
      ovh_never_deploy "$name" || printf '%s %s\n' "$name" "$rest"
    done
  else
    echo "orca-ide local local"
  fi
}

# ---- release gate (gate.sh, gate-post-ci.sh, release.sh) --------------------------------------
# Records live in $OVH_GATE_DIR/<40-char sha>/{premerge,postci}.env as KEY=value lines; RESULT=pass
# is what release.sh looks for. Overrides are appended to $OVH_GATE_DIR/overrides.log.
OVH_GATE_DIR=${OVH_GATE_DIR:-$OVH_STATE/gate}
OVH_VISUAL_BASELINE=${OVH_VISUAL_BASELINE:-$OVH_HOME/visual-baseline}

# ovh_static_structural_missing: stdin = paths only in the official deb; stdout = the ones that
# matter. Bundlers rename hashed chunks, so these are not structural: *chunk*, *-<8 chars>.js|css|mjs,
# *.map, and content-hashed assets named /<16 hex>.<ext> (the mobile web bundle), each optionally
# precompressed (.br / .gz).
ovh_static_structural_missing() {
  grep -vE '(chunk[^/]*|-[A-Za-z0-9_-]{8}\.(js|css|mjs)|\.map|/[0-9a-f]{16}\.(js|mjs|css|wasm|json|svg|png|woff2?))(\.br|\.gz)?$' | grep . || true
}

# ovh_gate_record <sha40> <premerge|postci> <pass|fail> [KEY=value...]: writes the record.
ovh_gate_record() {
  local sha=$1 stage=$2 result=$3 d f kv
  shift 3
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "ovh_gate_record: not a full sha: $sha" >&2; return 2; }
  case "$stage" in premerge|postci) ;; *) echo "ovh_gate_record: bad stage $stage" >&2; return 2 ;; esac
  case "$result" in pass|fail) ;; *) echo "ovh_gate_record: bad result $result" >&2; return 2 ;; esac
  d=$OVH_GATE_DIR/$sha; f=$d/$stage.env
  mkdir -p "$d"
  {
    echo "SHA=$sha"; echo "STAGE=$stage"; echo "RESULT=$result"
    echo "TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)"; echo "HOST=$(hostname)"
    for kv in "$@"; do printf '%s\n' "${kv//$'\n'/ }"; done
  } > "$f.tmp" && mv "$f.tmp" "$f"
}

# ovh_gate_get <sha40> <stage> <KEY>: prints the value (empty when missing).
ovh_gate_get() {
  local f=$OVH_GATE_DIR/$1/$2.env
  [ -f "$f" ] && sed -n "s/^$3=//p" "$f" | tail -1
  return 0
}

# ovh_gate_check <sha40>: exit 0 when both gate stages passed for exactly this commit; otherwise
# prints why to stderr and returns 1.
ovh_gate_check() {
  local sha=$1 stage r ok=0
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "gate: not a full commit sha: $sha" >&2; return 1; }
  for stage in premerge postci; do
    r=$(ovh_gate_get "$sha" "$stage" RESULT)
    if [ "$r" = pass ]; then continue; fi
    ok=1
    if [ -z "$r" ]; then
      echo "gate: no $stage gate record for $sha ($OVH_GATE_DIR/$sha/$stage.env)" >&2
    else
      echo "gate: $stage gate for $sha is '$r' ($(ovh_gate_get "$sha" "$stage" FAILED))" >&2
    fi
  done
  return $ok
}

# ovh_gate_override_log <sha40> <who> <why> <what>: appends one line to overrides.log.
ovh_gate_override_log() {
  mkdir -p "$OVH_GATE_DIR"
  printf '%s\t%s\tby=%s\tuser=%s\twhat=%s\twhy=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" \
    "${SUDO_USER:-$(id -un)}" "$4" "$(printf '%s' "$3" | tr '\t\n' '  ')" >> "$OVH_GATE_DIR/overrides.log"
}

# ---- same tree, same gate (gate.sh) ------------------------------------------------------------
# A release gates a candidate commit and then merges it; the merge commit's tree is often exactly
# the candidate's, and records are per commit. These carry a passing pre-merge record over by tree.
# ovh_gate_same_tree_pass <git dir> <sha40>: prints another commit with a passing premerge record
# whose tree (TREE= in the record, else from git) is <sha>'s tree; exit 1 when there is none.
ovh_gate_same_tree_pass() {
  local g=$1 sha=$2 tree f d t
  tree=$(git -C "$g" rev-parse -q --verify "$sha^{tree}" 2>/dev/null) || return 1
  for f in "$OVH_GATE_DIR"/*/premerge.env; do
    [ -f "$f" ] || continue
    d=$(basename "$(dirname "$f")")
    if ! [[ "$d" =~ ^[0-9a-f]{40}$ ]] || [ "$d" = "$sha" ]; then continue; fi
    [ "$(sed -n 's/^RESULT=//p' "$f" | tail -1)" = pass ] || continue
    t=$(sed -n 's/^TREE=//p' "$f" | tail -1)
    [ -n "$t" ] || t=$(git -C "$g" rev-parse -q --verify "$d^{tree}" 2>/dev/null) || continue
    if [ "$t" = "$tree" ]; then echo "$d"; return 0; fi
  done
  return 1
}
# ovh_gate_carry <git dir> <sha40>: when a commit with the same tree passed the pre-merge gate,
# writes a passing premerge record for <sha> naming it (CARRIED_FROM, NOTE) and prints that sha;
# exit 1 (nothing written) otherwise. Only passes carry: a failed or visual-pending run never does,
# and a pass from --accept-visual carries like any other pass.
ovh_gate_carry() {
  local g=$1 sha=$2 from k kv=()
  from=$(ovh_gate_same_tree_pass "$g" "$sha") || return 1
  for k in BASE RUN CONTACT_SHEET VISUAL ACCEPTED_BY TOLERANCE AUTO; do
    [ -z "$(ovh_gate_get "$from" premerge "$k")" ] || kv+=("$k=$(ovh_gate_get "$from" premerge "$k")")
  done
  ovh_gate_record "$sha" premerge pass "TREE=$(git -C "$g" rev-parse "$sha^{tree}")" "CARRIED_FROM=$from" \
    "NOTE=carried from $from, same tree" "${kv[@]}" || return 1
  echo "$from"
}

# ---- CI dispatch (ci-build.sh) -----------------------------------------------------------------
# ovh_find_dispatched_run <workflow file> <since ISO-8601 UTC> <ref>: prints the id of the
# workflow_dispatch run of <workflow> on $OVH_CI_BRANCH (filtered in jq, see below) created at or after <since> whose title
# names <ref> (the workflows' run-name carries -f ref), the oldest such. GitHub can take minutes
# to list a dispatched run, so it polls with backoff for about 10 minutes (OVH_DISPATCH_WAITS: the
# waits in seconds) and survives failing gh calls. Exit 1 when nothing matched.
ovh_find_dispatched_run() {
  local wf=$1 since=$2 ref=$3 w id
  for w in ${OVH_DISPATCH_WAITS:-5 5 10 10 15 15 20 20 30 30 30 30 30 30 30 30 30 30 30 30 30 30 30 30 30}; do
    sleep "$w"
    # Unfiltered list, filtered in jq: `gh run list --event workflow_dispatch` (and --branch) left
    # fresh dispatched runs out, even hours later, while the plain list showed them.
    id=$(gh run list -R "$OVH_FORK_REPO" --workflow "$wf" -L 50 --json databaseId,createdAt,displayTitle,event,headBranch \
      --jq "[.[] | select(.event == \"workflow_dispatch\" and .headBranch == \"$OVH_CI_BRANCH\" and .createdAt >= \"$since\" and (.displayTitle | contains(\"$ref\")))] | sort_by(.createdAt) | first | .databaseId // empty" \
      2>/dev/null) || id=""
    [ -z "$id" ] || { echo "$id"; return 0; }
  done
  return 1
}

# ---- remote gate host (gate.sh, gate-post-ci.sh) ----------------------------------------------
# With GATE_REMOTE set in update.conf the gates' Docker work runs on that host (the shared CI
# server ovh-ci-1, user ci-orca-overhedge) instead of here; orca-ide keeps driving them and keeps
# the records, run dirs and contact sheets. Nothing secret goes there: the source is cloned from
# the public fork, scripts / visual baseline / debs are copied in with rsync. See UPDATE-RUNBOOK 4.6.2.
#   GATE_REMOTE=ci-orca-overhedge@<address>       empty (default) = run here
#   GATE_REMOTE_KEY=$HOME/.ssh/ci-orca-overhedge  ssh key for that user
#   GATE_REMOTE_HOME=/home/ci-orca-overhedge/overhedge-build   each caller (host + OVH_HOME) works in
#                                                  its own <id>/ below it (ovh_gate_remote_dir): two work
#                                                  dirs on orca-ide never share a checkout there
#   GATE_REMOTE_CPUS=6  GATE_REMOTE_MEMORY=20g     the pre-merge container's limits there
#   GATE_REMOTE_CPUSET=12-17                       cores it is pinned to (empty = none). Why: with a
#                                                  bare CPU quota node/vitest/lint see all 18 cores,
#                                                  start 18 workers and stall in throttling (vitest
#                                                  and fixture page timeouts); pinned, they see 6
#   GATE_REMOTE_CGROUP=ci-orca-overhedge.slice     cgroup parent of every container there (the
#                                                  slice caps them all together: CPU and memory)
#   GATE_REMOTE_FALLBACK=local                     remote unreachable: local (run here) | fail
GATE_REMOTE=${GATE_REMOTE:-}
GATE_REMOTE_KEY=${GATE_REMOTE_KEY:-$HOME/.ssh/ci-orca-overhedge}
GATE_REMOTE_HOME=${GATE_REMOTE_HOME:-/home/ci-orca-overhedge/overhedge-build}
GATE_REMOTE_CPUS=${GATE_REMOTE_CPUS:-6}
GATE_REMOTE_MEMORY=${GATE_REMOTE_MEMORY:-20g}
GATE_REMOTE_CPUSET=${GATE_REMOTE_CPUSET-12-17}
GATE_REMOTE_CGROUP=${GATE_REMOTE_CGROUP:-ci-orca-overhedge.slice}
GATE_REMOTE_FALLBACK=${GATE_REMOTE_FALLBACK:-local}

# ---- yield to the gate host's own CI (ovh-ci-1 runs the team's PR jobs on runners ci-r1..r6) ----
# Before Docker work there the gates wait while the host is busy: GATE_REMOTE_MAX_JOBS or more
# runner jobs running (Runner.Worker processes), or a 1-minute load above GATE_REMOTE_MAX_LOAD.
# Waits follow GATE_REMOTE_WAITS (seconds, ~30 min in all); then the gate runs anyway and logs it.
# Read-only: it only counts processes and reads /proc/loadavg, never touches the runners.
GATE_REMOTE_MAX_JOBS=${GATE_REMOTE_MAX_JOBS:-4}
GATE_REMOTE_MAX_LOAD=${GATE_REMOTE_MAX_LOAD:-12}
GATE_REMOTE_WAITS=${GATE_REMOTE_WAITS:-60 60 120 120 180 180 240 240 300 300}
# ovh_gate_host_load: prints "<running runner jobs> <1-minute load>" of the gate host.
ovh_gate_host_load() {
  # [R]unner: the remote shell's own command line must not count as a job.
  # shellcheck disable=SC2016  # expands on the gate host, not here
  ovh_rssh 'echo "$(pgrep -c -f "[R]unner\.Worker" || true) $(cut -d" " -f1 /proc/loadavg)"'
}
# ovh_gate_host_busy <jobs> <load>: true when either is over its limit (unknown values: not busy).
ovh_gate_host_busy() {
  awk -v j="$1" -v l="$2" -v mj="$GATE_REMOTE_MAX_JOBS" -v ml="$GATE_REMOTE_MAX_LOAD" \
    'BEGIN { exit !((j ~ /^[0-9]+$/ && j + 0 >= mj + 0) || (l ~ /^[0-9.]+$/ && l + 0 > ml + 0)) }'
}
# ovh_gate_wait_for_host: returns once the gate host is not busy, or after the last wait.
ovh_gate_wait_for_host() {
  local w jobs load waited=0
  for w in $GATE_REMOTE_WAITS last; do
    read -r jobs load < <(ovh_gate_host_load 2>/dev/null || echo "? ?") || true
    if ! ovh_gate_host_busy "${jobs:-?}" "${load:-?}"; then
      [ "$waited" = 0 ] || log "gate host free after ${waited}s (runner jobs ${jobs:-?}, load ${load:-?})"
      return 0
    fi
    [ "$w" != last ] || break
    log "gate host busy (runner jobs ${jobs:-?}, load ${load:-?}); waiting ${w}s so the team's PR jobs go first"
    ${OVH_SLEEP:-sleep} "$w"
    waited=$((waited + w))
  done
  log "gate host still busy after ${waited}s (runner jobs ${jobs:-?}, load ${load:-?}); running anyway"
}

ovh_rssh_opts() { printf '%s' "-i $GATE_REMOTE_KEY -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 -o ServerAliveCountMax=6"; }
# ovh_rssh <command string>: runs it on the gate host (login shell not needed; plain bash).
ovh_rssh() {
  local o
  read -ra o <<< "$(ovh_rssh_opts)"
  # shellcheck disable=SC2029  # callers build the remote command here on purpose
  ssh "${o[@]}" "$GATE_REMOTE" "$@"
}
# ovh_rsync <rsync args...>: rsync over the same ssh options (remote paths as $GATE_REMOTE:<path>).
ovh_rsync() { rsync -a -e "ssh $(ovh_rssh_opts)" "$@"; }

# ovh_gate_where: prints "remote" when GATE_REMOTE is set and answers with a working Docker,
# "local" when it is unset (or unreachable with GATE_REMOTE_FALLBACK=local), "none" otherwise.
ovh_gate_where() {
  [ -n "$GATE_REMOTE" ] || { echo local; return 0; }
  if ovh_rssh 'docker info >/dev/null 2>&1 && echo ok' 2>/dev/null | grep -qx ok; then echo remote; return 0; fi
  echo "gate host $GATE_REMOTE unreachable or without Docker" >&2
  if [ "$GATE_REMOTE_FALLBACK" = local ]; then echo "running here instead (GATE_REMOTE_FALLBACK=local)" >&2; echo local; else echo none; fi
}

# ovh_gate_remote_dir: this caller's dir on the gate host, $GATE_REMOTE_HOME/<8 hex of host:OVH_HOME>.
# gate.sh's lock is per OVH_HOME, so one dir is never used by two gate runs at once.
ovh_gate_remote_dir() {
  printf '%s/%s' "$GATE_REMOTE_HOME" "$(printf '%s:%s' "$(hostname)" "$OVH_HOME" | sha1sum | cut -c1-8)"
}
# ovh_remote_sync_scripts <local scripts dir>: mirrors this tooling to <remote dir>/scripts.
ovh_remote_sync_scripts() {
  local d
  d=$(ovh_gate_remote_dir)/scripts
  ovh_rssh "mkdir -p '$d'" && ovh_rsync --delete --exclude '*.conf' "$1/" "$GATE_REMOTE:$d/"
}
