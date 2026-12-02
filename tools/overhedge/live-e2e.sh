#!/usr/bin/env bash
# live-e2e.sh <deb-file-name-in-artifacts> [--label <name>] [--keep]
#
# Scripted live end-to-end check of a built deb, in a throwaway ubuntu:24.04 container (3 CPUs,
# 8 GB, bridge network, no published ports, artifacts mounted read-only). Nothing live is used:
# not the orca-ide service, not /usr/bin/orca*, not ~/.config/orca, no real chats.
# Inside (e2e/inside.sh): headless `orca-ide serve --no-pairing` as a throwaway user, a fake
# `claude` (Orca's scripted Agent SDK fixture, e2e/fake-claude.mjs), four throwaway chats renamed
# lc-alpha / lc-beta / lc-dup / lc-dup, then: `orca chat list`, `orca chat send` as a chat,
# the recipient's inbox, `orca chat reply`, refusals (ambiguous / unknown name, leading /,
# a chat named with --from), case-insensitive names, and the fork's RPCs
# (agentSession.remoteControl, accounts.claudeChatAccounts, accounts.migrateClaudeChats dry run,
# agent.chatDirectory, agent.sendToChat refusal); serve must stay up without crash lines.
# Output: ~/overhedge-build/live-e2e/<label>/out/ (run.txt has the PASS/FAIL lines).
# Exit 0 when every check passed. The container is removed unless --keep.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
. "$here/lib.sh"
[ $# -ge 1 ] || { sed -n '2,16p' "$0"; exit 2; }
DEB=$1; shift; L=""; keep=0
while [ $# -gt 0 ]; do
  case "$1" in --label) L=$2; shift ;; --keep) keep=1 ;; *) echo "unknown arg $1" >&2; exit 2 ;; esac
  shift
done
[ -f "$OVH_ARTIFACTS/$DEB" ] || { echo "missing $OVH_ARTIFACTS/$DEB" >&2; exit 2; }
[ -n "$L" ] || L=$(echo "$DEB" | sed -nE 's/.*\.g([0-9a-f]{10})_amd64\.deb$/\1/p')
[ -n "$L" ] || L=adhoc
W=$OVH_HOME/live-e2e/$L; OUT=$W/out; C=ovh-live-e2e-$L
docker rm -f "$C" >/dev/null 2>&1
# Files the container wrote as root: remove them from inside a container.
[ -d "$W" ] && docker run --rm -v "$W":/x ubuntu:24.04 sh -c 'rm -rf /x/* /x/.[!.]*' >/dev/null 2>&1
mkdir -p "$OUT"
cp "$here"/e2e/* "$W/"
docker run -d --name "$C" --cpus "${CPUS:-3}" --memory 8g ${OVH_DOCKER_CGROUP:+--cgroup-parent "$OVH_DOCKER_CGROUP"} --network bridge \
  -v "$OVH_ARTIFACTS":/artifacts:ro -v "$W":/e2e ubuntu:24.04 sleep infinity >/dev/null
docker exec "$C" bash -lc "export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq /artifacts/$DEB procps git jq python3 xvfb xauth dbus dbus-x11 >/dev/null 2>&1; dpkg-query -W orca-ide" > "$OUT/install.txt" 2>&1
if grep -q '^orca-ide' "$OUT/install.txt"; then
  docker exec "$C" bash /e2e/inside.sh > "$OUT/run.txt" 2>&1
  rc=$?
else
  echo "FAIL install: $(tail -1 "$OUT/install.txt")" > "$OUT/run.txt"; rc=1
fi
if [ "$keep" = 1 ]; then echo "kept container $C" >> "$OUT/run.txt"; else docker rm -f "$C" >/dev/null && echo "removed $C" >> "$OUT/run.txt"; fi
docker run --rm -v "$W":/x ubuntu:24.04 chmod -R a+rwX /x >/dev/null 2>&1
# Redact the transcript copies kept on disk (the container used no real accounts; belt and braces).
for f in "$OUT"/*.txt; do ovh_redact < "$f" > "$f.r" && mv "$f.r" "$f"; done
grep -E '^(PASS|FAIL|E2E) ' "$OUT/run.txt"
echo "LIVE_E2E_OUT=$OUT"
exit "$rc"
