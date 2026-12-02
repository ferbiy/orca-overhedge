#!/usr/bin/env bash
# shellcheck disable=SC2317  # the step functions below run through step()
# Runs INSIDE gate.sh's node:24 container (checkout at /w, run dir at /run-gate, gate tools at
# /gate-tools, visual baseline at /baseline read-only). Never run it on a host.
# Each step writes "<step>=<exit code>" to /run-gate/results.env and its log to /run-gate/<step>.log.
set -u
R=/run-gate
: > "$R/results.env"
step() { # step <name> <command...>
  local n=$1 rc; shift
  echo "[gate] $n ..." >&2
  ( "$@" ) > "$R/$n.log" 2>&1; rc=$?
  echo "$n=$rc" >> "$R/results.env"
  echo "[gate] $n=$rc" >&2
  return $rc
}
skip() { echo "$1=skipped" >> "$R/results.env"; echo "[gate] $1 skipped ($2)" >&2; }

git config --global --add safe.directory '*'
corepack enable >/dev/null 2>&1 && corepack prepare pnpm@12.14.0 --activate >/dev/null 2>&1

# mobile/ has its own lockfile; build:mobile-web needs it.
install_deps() { pnpm install --frozen-lockfile && pnpm -C mobile install --frozen-lockfile; }
if ! step install install_deps; then
  for s in rpc_catalog tc lint tests mobile_web fmt shots visual; do skip "$s" "install failed"; done
  chown -R "${HOST_UID:-0}:${HOST_GID:-0}" "$R" /w 2>/dev/null
  exit 0
fi
# The committed RPC params catalog must match what the code generates.
rpc_catalog() {
  # The generator imports the workspace packages' dist/ (built by `pnpm tc` too; a clean checkout has none).
  node config/scripts/workspace-package-build/build-workspace-packages.mjs || return 1
  pnpm generate:rpc-params-catalog || return 1
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "the generated RPC params catalog differs from the committed one:"; git status --short; git diff --stat
    git checkout -q -- .
    return 1
  fi
}
step rpc_catalog rpc_catalog
step tc pnpm tc
step lint pnpm lint
tests() {
  mapfile -t T < <(grep . "$R/tests.txt" || true)
  [ "${#T[@]}" -gt 0 ] || { echo "no test files"; return 0; }
  echo "${#T[@]} test files"
  pnpm vitest run --config config/vitest.config.ts "${T[@]}"
}
step tests tests
step mobile_web pnpm run build:mobile-web
fmt() {
  mapfile -t F < <(grep . "$R/fmt.txt" || true)
  [ "${#F[@]}" -gt 0 ] || { echo "no changed source files"; return 0; }
  pnpm exec oxfmt --check "${F[@]}"
}
step fmt fmt

if [ "${GATE_VISUAL:-1}" = 0 ]; then
  skip shots "--no-visual"; skip visual "--no-visual"
else
  shots() {
    (pnpm exec playwright-core install --with-deps chromium-headless-shell || npx -y playwright@1.64.1 install --with-deps chromium-headless-shell) > "$R/playwright-install.log" 2>&1 || { echo "playwright install failed"; tail -20 "$R/playwright-install.log"; return 1; }
    # Fork fixtures: ids under overhedge/ or files under a fork-owned overhedge/ folder.
    pnpm --silent fixtures:shot --list > "$R/fixtures-all.txt" || return 1
    # Plus every fixture of a *.fixture.tsx the fork adds or changes against upstream (gate.sh).
    bash /gate-tools/select-fixtures.sh "$R/fixtures-all.txt" "$R/fixture-files.txt" "${GATE_FIXTURE_PATTERN:-overhedge}" > "$R/fixtures.txt"
    echo "$(wc -l < "$R/fixtures.txt") fixtures"
    [ -s "$R/fixtures.txt" ] || { echo "no fork fixtures found"; return 1; }
    rm -rf "$R/shots"; mkdir -p "$R/shots"
    mapfile -t IDS < "$R/fixtures.txt"
    pnpm --silent fixtures:shot "${IDS[@]}" --theme both --scale 2 --out "$R/shots" --json > "$R/shots.json"
    pnpm --silent fixtures:shot --stop > /dev/null 2>&1
    # A fixture that fails to render fails the step; console errors on the page are reported only
    # (some fixtures log stand-in "not paired" errors by design).
    node /gate-tools/visual/shots-check.mjs "$R/shots.json" "$(( $(wc -l < "$R/fixtures.txt") * 2 ))"
  }
  # Up to 3 attempts: on slower hosts (the gate host ovh-ci-1) the first page load of a cold
  # fixture server (in --list or in the shots) can pass Playwright's fixed 30 s goto timeout. The
  # server keeps running between attempts (it stops itself when idle), so Vite's transforms done
  # during the timed-out load make the next one fast; shots() stops it after a full success.
  shots_retry() {
    local i
    for i in 1 2 3; do
      shots && return 0
      [ "$i" = 3 ] || echo "== shots attempt $i failed; retrying with the fixture server still warm"
    done
    pnpm --silent fixtures:shot --stop > /dev/null 2>&1
    return 1
  }
  if step shots shots_retry; then
    step visual node /gate-tools/visual/visual-diff.mjs --current "$R/shots" --baseline /baseline \
      --out "$R/visual" --title "Visual gate ${GATE_SHA:-}" --tolerance "${GATE_VISUAL_TOLERANCE:-0.0002}"
  else
    skip visual "shots failed"
  fi
fi
# Hand the run dir and the checkout back to the host user (the host cleans and re-checks-out /w).
chown -R "${HOST_UID:-0}:${HOST_GID:-0}" "$R" /w 2>/dev/null
exit 0
