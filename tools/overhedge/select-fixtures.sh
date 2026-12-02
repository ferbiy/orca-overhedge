#!/usr/bin/env bash
# select-fixtures.sh <fixtures-all.txt> <fixture-files.txt> [pattern]   (used by gate-inside.sh)
# fixtures-all.txt: `pnpm fixtures:shot --list` lines, "<id><TAB><file>". fixture-files.txt: one
# *.fixture.tsx path per line, the fork's added or changed fixture files against the upstream tag
# (gate.sh writes it; may be missing or empty). Prints the ids to shoot, sorted and unique: every
# fixture whose id starts with <pattern>/ or whose file sits under a <pattern>/ folder (default
# overhedge), plus every fixture of a listed file (e.g. a fork fixture outside overhedge/ folders).
set -euo pipefail
all=$1; files=${2:-/dev/null}; pat=${3:-overhedge}
[ -f "$files" ] || files=/dev/null
awk -F'\t' -v pat="$pat" '
  FILENAME == ARGV[1] { if ($0 != "") keep[$0] = 1; next }
  $1 ~ "^" pat "/" || $2 ~ "/" pat "/" || ($2 in keep) { print $1 }
' "$files" "$all" | sort -u
