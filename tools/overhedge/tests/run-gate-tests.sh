#!/usr/bin/env bash
# run-gate-tests.sh: the release gate's own tests, in disposable containers on orca-ide.
#   1. node:24      node --test visual/visual.test.mjs  (PNG reader/writer, diff, anomaly checks)
#   2. ubuntu:24.04 tests/gate-tests.sh                  (records, accept, release.sh refusal, shellcheck)
# Exit 0 when both pass.
set -uo pipefail
T=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
rc=0
docker run --rm -v "$T":/t:ro -w /t node:24 node --test visual/visual.test.mjs 2>&1 | grep -E '^(not ok|ok|# (pass|fail))|^ℹ (pass|fail)|✖' || true
docker run --rm -v "$T":/t:ro -w /t node:24 node --test visual/visual.test.mjs >/dev/null 2>&1 || rc=1
docker run --rm -v "$T":/t:ro ubuntu:24.04 bash -c \
  'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq >/dev/null && apt-get install -y -qq git shellcheck nodejs util-linux jq python3 >/dev/null 2>&1; bash /t/tests/gate-tests.sh' || rc=1
exit $rc
