# shellcheck shell=bash
# Lead-chat safeguards for deploy.sh (sourced; needs lib.sh). After the build 58 night restart
# (2026-12-04) ended maestro and workflow with their timers, without a word:
#   lead_check         defer while a lead chat (DEPLOY_NOTIFY_CHATS) is alive or any Claude chat
#                      has a live session cron or a pending /loop wake-up (lead-chats.py decides)
#   lead_notice        before a restart: tell each lead chat what restarts, when and which build,
#                      then deploy.sh waits DEPLOY_NOTICE_GRACE_MIN minutes
#   lead_postponed     the announced restart did not happen (a chat became busy during the grace)
#   lead_nudge         after the restart: "your timers/loops are gone, re-arm them"
# Messages go with `orca-ide chat send --to <name>` (local mail; a name not open is refused and
# logged). Settings (update.conf): DEPLOY_NOTIFY_CHATS (comma-separated, default maestro,workflow;
# empty = no notices and no lead check), DEPLOY_NOTICE_GRACE_MIN (default 10),
# DEPLOY_DEFER_ON_LEADS (1 = defer while leads live, the default; 0 = notice only).

DEPLOY_NOTIFY_CHATS=${DEPLOY_NOTIFY_CHATS-maestro,workflow}
DEPLOY_NOTICE_GRACE_MIN=${DEPLOY_NOTICE_GRACE_MIN:-10}
DEPLOY_DEFER_ON_LEADS=${DEPLOY_DEFER_ON_LEADS:-1}
LEAD_CHATS_CMD=${OVH_LEAD_CHATS_CMD:-python3 $here/lead-chats.py}

lead_names() { tr ',' '\n' <<<"$DEPLOY_NOTIFY_CHATS" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' | grep . || true; }

# lead_check: fills lead_reasons; returns 0 nothing alive, 1 something alive, 2 cannot tell.
lead_reasons=()
lead_check() {
  lead_reasons=()
  [ -n "$(lead_names)" ] || return 0
  local out rc=0
  out=$($LEAD_CHATS_CMD --names "$DEPLOY_NOTIFY_CHATS" 2>&1) || rc=$?
  [ -z "$out" ] || mapfile -t lead_reasons <<<"$out"
  case "$rc" in 0|1|2) return "$rc" ;; *) lead_reasons+=("lead-chats.py failed ($rc)"); return 2 ;; esac
}

# _lead_send <subject> <body>: sends to every lead name; logs each outcome; never fails.
_lead_send() {
  local name rc
  while read -r name; do
    [ -n "$name" ] || continue
    if [ "${dry:-0}" = 1 ]; then log "DRY-RUN: would send to chat '$name': $1"; continue; fi
    rc=0
    timeout 60 "$ORCA_CLI" chat send --to "$name" --type status --subject "$1" --body "$2" >/dev/null 2>&1 || rc=$?
    log "message to chat '$name' ($1): $([ "$rc" = 0 ] && echo sent || echo "not sent, exit $rc")"
  done < <(lead_names)
}

_lead_build() { sed -nE 's/.*\+overhedge\.([0-9]+)\..*/\1/p' <<<"$1"; }

# lead_notice <new version> <grace minutes>
lead_notice() {
  local b at
  b=$(_lead_build "$1"); at=$(date -u -d "+$2 min" +%H:%M 2>/dev/null || date -u +%H:%M)
  _lead_send "Orca restart at $at UTC (build ${b:-?})" \
    "Orca on $(hostname) restarts at $at UTC (in $2 min) to install build ${b:-?} ($1). The restart ends this chat's process and every timer or loop in it (session crons, /loop wake-ups); the conversation and the terminals stay. After the restart you get a message to re-arm them. Finish or pause what you are doing before $at UTC."
}

# lead_postponed <new version>
lead_postponed() {
  _lead_send "Orca restart postponed (build $(_lead_build "$1"))" \
    "The announced Orca restart for build $(_lead_build "$1") ($1) is postponed: a chat became busy during the notice period. Nothing restarted; your timers and loops are untouched."
}

# lead_nudge <version now running> [what happened]
lead_nudge() {
  local b; b=$(_lead_build "$1")
  _lead_send "Orca restarted (build ${b:-?})" \
    "Orca restarted for build ${b:-?} ($1)${2:+, $2}; your timers/loops are gone, re-arm them."
}
