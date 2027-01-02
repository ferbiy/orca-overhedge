// Overhedge: the helper that swaps in a new build after Orca quits (an app cannot replace its own
// running bundle). Orca writes it next to the staged build and starts it detached; it waits for
// Orca's pid, backs up the data folder (one verified backup kept, skipped when the disk is low,
// update stopped when the copy fails), keeps the current build as the one previous build, moves the
// new one in, clears quarantine and relaunches.
// Every step goes to the log. Any failure before the new build is in place leaves the old one.
import { basename, dirname, join } from 'node:path'

export type ForkSwapMode = 'mac' | 'appimage'

export type ForkSwapInput = {
  mode: ForkSwapMode
  pid: number
  /** The running build: `/Applications/Orca.app` or the AppImage file. */
  current: string
  /** The verified new build, unpacked. */
  incoming: string
  dataDir: string
  backupRoot: string
  logFile: string
  /** Removed after a swap (holds the download and this script). */
  staging: string
  relaunch: boolean
  waitSeconds?: number
}

const DEFAULT_WAIT_SECONDS = 15 * 60

/** `Orca.app` -> `Orca-previous.app`; `Orca.AppImage` -> `Orca-previous.AppImage`. */
export function previousBuildPath(current: string): string {
  const name = basename(current)
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  return join(dirname(current), `${stem}-previous${ext}`)
}

export function forkSwapArgs(input: ForkSwapInput): string[] {
  return [
    input.mode,
    String(input.pid),
    input.current,
    input.incoming,
    previousBuildPath(input.current),
    input.dataDir,
    input.backupRoot,
    input.logFile,
    input.staging,
    input.relaunch ? '1' : '0',
    String(input.waitSeconds ?? DEFAULT_WAIT_SECONDS)
  ]
}

export const FORK_UPDATE_SWAP_SCRIPT = [
  '#!/bin/bash',
  '# Overhedge self-update: swaps in a new Orca build after the running one quits. Written by Orca.',
  'set -u',
  'mode="$1"; pid="$2"; current="$3"; incoming="$4"; previous="$5"',
  'data_dir="$6"; backup_root="$7"; log_file="$8"; staging="$9"; shift 9',
  'relaunch="$1"; wait_seconds="$2"',
  'mkdir -p "$(dirname "$log_file")"',
  'log() { printf "%s %s\\n" "$(date "+%Y-%m-%dT%H:%M:%S")" "$*" >> "$log_file"; }',
  'start_app() {',
  '  [ "$relaunch" = 1 ] || return 0',
  '  if [ "$mode" = mac ]; then open "$1" >>"$log_file" 2>&1 || log "could not relaunch $1"',
  '  else nohup "$1" >/dev/null 2>&1 & fi',
  '  log "relaunched $1"',
  '}',
  'log "start: mode=$mode pid=$pid current=$current incoming=$incoming"',
  'lock="$staging/.swap-lock"',
  'if ! mkdir "$lock" 2>/dev/null; then log "another helper already waits for this build"; exit 0; fi',
  'trap \'rmdir "$lock" 2>/dev/null\' EXIT',
  'waited=0',
  'while kill -0 "$pid" 2>/dev/null; do',
  '  if [ "$waited" -ge "$wait_seconds" ]; then',
  '    log "Orca (pid $pid) did not quit within $wait_seconds s; nothing changed"; exit 1',
  '  fi',
  '  sleep 1; waited=$((waited + 1))',
  'done',
  'log "Orca quit after $waited s"',
  'if [ ! -e "$incoming" ]; then log "new build missing at $incoming; nothing changed"; start_app "$current"; exit 1; fi',
  '',
  '# Returns 0 when a verified backup was published or skipped on purpose (low disk, no data),',
  '# 1 when it failed. Older backups are deleted only after a new one is published.',
  'count_entries() { (cd "$1" && find . \\( -type f -o -type d -o -type l \\) -print0) | tr -cd "\\0" | wc -c | tr -d " "; }',
  'backup_data() {',
  '  if [ ! -d "$data_dir" ]; then log "no data folder at $data_dir; no backup"; return 0; fi',
  '  if ! mkdir -p "$backup_root"; then log "cannot create $backup_root; no backup"; return 1; fi',
  '  need_kb=$(du -sk "$data_dir" 2>/dev/null | awk "{print \\$1}")',
  '  free_kb=$(df -Pk "$backup_root" 2>/dev/null | awk "NR==2 {print \\$4}")',
  '  margin_kb=$((2 * 1024 * 1024))',
  '  if [ -z "$need_kb" ] || [ -z "$free_kb" ] || [ "$free_kb" -lt $((need_kb + margin_kb)) ]; then',
  '    log "SKIPPED data backup: low disk (free $free_kb KB, data $need_kb KB, 2 GB margin)"; return 0',
  '  fi',
  '  dest="$backup_root/orca-data-$(date "+%Y%m%d-%H%M%S")"',
  '  partial="$dest.partial"; list="$staging/backup-entries"',
  '  rm -rf "$partial"',
  '  # Files, folders and links only: sockets and pipes (the terminal host) cannot be copied.',
  '  if ! (cd "$data_dir" && find . \\( -type f -o -type d -o -type l \\) -print0) > "$list"; then',
  '    log "data backup FAILED: could not list $data_dir"; return 1',
  '  fi',
  '  if ! mkdir -p "$partial"; then log "data backup FAILED: cannot create $partial"; return 1; fi',
  '  (cd "$data_dir" && tar -cf - --no-recursion --null -T "$list") 2>>"$log_file" | (cd "$partial" && tar -xpf -) 2>>"$log_file"',
  '  statuses=("${PIPESTATUS[@]}"); created=${statuses[0]}; extracted=${statuses[1]}',
  '  if [ "$created" = 1 ] && tar --version 2>/dev/null | grep -q GNU; then',
  '    log "data backup: GNU tar saw files change while reading (exit 1); kept those copies"; created=0',
  '  fi',
  '  want=$(tr -cd "\\0" < "$list" | wc -c | tr -d " ")',
  '  got=$(count_entries "$partial")',
  '  if [ "$created" != 0 ] || [ "$extracted" != 0 ] || [ "$got" != "$want" ]; then',
  '    rm -rf "$partial"',
  '    log "data backup FAILED (tar $created/$extracted, $got of $want entries, errors above); older backups kept"',
  '    return 1',
  '  fi',
  '  if ! mv "$partial" "$dest"; then',
  '    rm -rf "$partial"; log "data backup FAILED: could not publish $dest; older backups kept"; return 1',
  '  fi',
  '  log "data backup: $dest ($got entries)"',
  '  for old in "$backup_root"/orca-data-*; do',
  '    [ -e "$old" ] || continue',
  '    [ "$old" = "$dest" ] && continue',
  '    rm -rf "$old" && log "removed older backup $old"',
  '  done',
  '  return 0',
  '}',
  'if ! backup_data; then',
  '  log "update stopped: no verified data backup; the old build stays"; start_app "$current"; exit 1',
  'fi',
  '',
  'in_use() { command -v pgrep >/dev/null 2>&1 && pgrep -f -- "$1/" >/dev/null 2>&1; }',
  'aside="$previous"',
  'if [ -e "$previous" ]; then',
  '  if [ "$mode" = mac ] && in_use "$previous"; then',
  '    aside="${previous%.app}-$(date "+%Y%m%d-%H%M%S").app"',
  '    log "kept $previous: a process still runs from it (old terminals); this build goes to $aside, remove it by hand later"',
  '  else',
  '    rm -rf "$previous" && log "removed older previous build $previous"',
  '  fi',
  'fi',
  'if ! mv "$current" "$aside"; then log "could not move $current aside; nothing changed"; start_app "$current"; exit 1; fi',
  'if ! mv "$incoming" "$current"; then',
  '  log "could not move the new build in; restoring the old one"',
  '  # A failed move can leave part of the new build there; mv would put the old one inside it.',
  '  if [ -e "$current" ]; then rm -rf "$current" && log "removed the half-moved build at $current"; fi',
  '  if [ -e "$current" ] || ! mv "$aside" "$current"; then log "RESTORE FAILED: the old build is at $aside"; exit 1; fi',
  '  start_app "$current"; exit 1',
  'fi',
  'log "kept the old build as $aside"',
  'if [ "$mode" = mac ]; then',
  '  command -v xattr >/dev/null 2>&1 && xattr -dr com.apple.quarantine "$current" 2>/dev/null',
  'else',
  '  chmod 755 "$current"',
  'fi',
  'log "installed the new build at $current"',
  'rm -rf "$staging" && log "removed the download $staging"',
  'start_app "$current"',
  'log "done"',
  ''
].join('\n')
