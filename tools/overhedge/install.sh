#!/usr/bin/env bash
# install.sh [--with-units]   (run on orca-ide from a checkout of overhedge/ci)
#
# Copies tools/overhedge/* (and its visual/, e2e/, tests/ folders) to ~/overhedge-build/scripts/, the runbook to
# ~/overhedge-build/UPDATE-RUNBOOK.md, creates update.conf / hosts.conf from the examples when they
# do not exist yet (never overwrites them), state/ and logs/ dirs, the fork clone's pre-push guard
# (when ~/overhedge-build/fork exists). With --with-units also installs the systemd units to
# /etc/systemd/system and reloads systemd (sudo); enabling the timers is a separate, explicit step:
#   sudo systemctl enable --now overhedge-update.timer overhedge-deploy.timer
# On a deploy-only host (a second server we deploy to; not team-server, see the runbook, section 8) run it without --with-units: only deploy.sh, lib.sh and
# the dirs are needed there.
set -euo pipefail
src=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$src/../.." && pwd)
B=${OVH_HOME:-$HOME/overhedge-build}
mkdir -p "$B/scripts" "$B/state/pending" "$B/logs" "$B/artifacts"
chmod 700 "$B/state" "$B/logs"
for f in "$src"/*.sh "$src"/*.py "$src"/*.js "$src"/*.json "$src"/*.md "$src"/*.example; do
  # Scripts run directly (*.sh, and slack-notify.py from release.sh and NOTIFY_CMD) stay executable.
  install -m "$( { [[ $f == *.sh ]] || [ "$(head -c 2 "$f")" = '#!' ]; } && echo 755 || echo 644)" "$f" "$B/scripts/"
done
# The release gate's helpers (gate.sh mounts visual/, live-e2e.sh copies e2e/; tests/ for run-gate-tests.sh).
for d in visual e2e tests; do
  rm -rf "${B:?}/scripts/$d"; mkdir -p "$B/scripts/$d"
  cp -R "$src/$d/." "$B/scripts/$d/"
  find "$B/scripts/$d" -type f -name '*.sh' -exec chmod 755 {} +
done
[ -f "$repo/docs/overhedge/UPDATE-RUNBOOK.md" ] && install -m 644 "$repo/docs/overhedge/UPDATE-RUNBOOK.md" "$B/UPDATE-RUNBOOK.md"
[ -f "$B/update.conf" ] || install -m 644 "$src/update.conf.example" "$B/update.conf"
[ -f "$B/hosts.conf" ] || install -m 644 "$src/hosts.conf.example" "$B/hosts.conf"
if [ -d "$B/fork/.git" ]; then install -m 755 "$src/pre-push-guard.sh" "$B/fork/.git/hooks/pre-push"; fi
echo "installed scripts into $B/scripts (rev $(git -C "$repo" rev-parse --short HEAD 2>/dev/null || echo '?'))"
if [ "${1:-}" = --with-units ]; then
  sudo install -m 644 "$src"/systemd/overhedge-*.service "$src"/systemd/overhedge-*.timer /etc/systemd/system/
  sudo systemctl daemon-reload
  echo "units installed; enable with: sudo systemctl enable --now overhedge-update.timer overhedge-deploy.timer"
fi
