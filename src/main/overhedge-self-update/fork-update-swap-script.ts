// Overhedge: the helper that swaps in a new build after Orca quits (an app cannot replace its own
// running bundle). Orca writes it next to the staged build and starts it detached; it waits for
// Orca's pid, backs up the data folder (one backup kept, skipped when the disk is low), keeps the
// current build as the one previous build, moves the new one in, clears quarantine and relaunches.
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
  'regular_files() { find "$1" -type f 2>/dev/null | wc -l | tr -d " "; }',
  'backup_data() {',
  '  if [ ! -d "$data_dir" ]; then log "no data folder at $data_dir; no backup"; return 0; fi',
  '  if ! mkdir -p "$backup_root"; then log "cannot create $backup_root; no backup"; return 0; fi',
  '  need_kb=$(du -sk "$data_dir" 2>/dev/null | awk "{print \\$1}")',
  '  free_kb=$(df -Pk "$backup_root" 2>/dev/null | awk "NR==2 {print \\$4}")',
  '  margin_kb=$((2 * 1024 * 1024))',
  '  if [ -z "$need_kb" ] || [ -z "$free_kb" ] || [ "$free_kb" -lt $((need_kb + margin_kb)) ]; then',
  '    log "SKIPPED data backup: low disk (free $free_kb KB, data $need_kb KB, 2 GB margin)"; return 0',
  '  fi',
  '  dest="$backup_root/orca-data-$(date "+%Y%m%d-%H%M%S")"',
  '  rm -rf "$dest.partial"',
  '  # Sockets and pipes cannot be copied; cp reports them and copies everything else.',
  '  cp -pR "$data_dir" "$dest.partial" 2>>"$log_file"',
  '  if [ "$(regular_files "$dest.partial")" -ge "$(regular_files "$data_dir")" ]; then',
  '    mv "$dest.partial" "$dest"',
  '    log "data backup: $dest"',
  '    for old in "$backup_root"/orca-data-*; do',
  '      [ -e "$old" ] || continue',
  '      [ "$old" = "$dest" ] && continue',
  '      rm -rf "$old" && log "removed older backup $old"',
  '    done',
  '  else',
  '    mv "$dest.partial" "$dest-incomplete"',
  '    log "data backup incomplete (errors above): $dest-incomplete; older backups kept"',
  '  fi',
  '}',
  'backup_data',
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
  '  mv "$aside" "$current" || log "RESTORE FAILED: the old build is at $aside"',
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
