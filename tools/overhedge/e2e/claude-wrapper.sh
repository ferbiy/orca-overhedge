#!/usr/bin/env bash
# Fake `claude`: Orca's scripted Agent SDK fixture run on Orca's own Electron as node.
sid=""
for a in "$@"; do case "$a" in --session-id=*) sid="${a#--session-id=}";; esac; done
export ELECTRON_RUN_AS_NODE=1
for a in "$@"; do [ "$a" = "-p" ] && { export ORCA_SDK_CONTRACT_SCENARIO_PATH=/e2e/empty-scenario.json; exec /opt/Orca/orca-ide /e2e/fake-claude.mjs "$@"; }; done
if [ -n "$sid" ]; then
  sed "s/11111111-2222-4333-8444-555555555555/$sid/g" /tmp/scenario-rounds.json > "/tmp/scenario-$sid.json"
  export ORCA_SDK_CONTRACT_SCENARIO_PATH="/tmp/scenario-$sid.json"
fi
exec /opt/Orca/orca-ide /e2e/fake-claude.mjs "$@"
