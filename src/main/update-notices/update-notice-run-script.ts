// A run's exit code goes to a file from the terminal itself, so it survives an Orca restart meanwhile.
import {
  quotePosixShell,
  quotePosixShellUnlessPlain
} from '../../shared/shell/launch/shell-argument-quoting'
import {
  getPowerShellEscapeNativeArgsFunction,
  quotePowerShellLiteral
} from '../../shared/shell/launch/powershell-native-argument'

import type { UpdateNoticeCommandProblem } from '../../shared/update-notices/update-notice-contract'

export type UpdateRunPaths = {
  script: string
  pid: string
  exit: string
  /** The tool's progress file as the command left it. */
  progress: string
}

/** Windows runs only what reaches the program unchanged; batch files re-read their arguments. */
export function updateCommandProblem(
  command: readonly string[],
  platform: NodeJS.Platform = process.platform
): UpdateNoticeCommandProblem | null {
  if (platform !== 'win32') {
    return null
  }
  const [program = '', ...args] = command
  if (!/\.exe$/i.test(program)) {
    return 'windows-program'
  }
  return args.some((arg) => arg === '' || arg === '--%' || arg.includes('"'))
    ? 'windows-arguments'
    : null
}

/** The pid, and on Linux what tells this process from a later one with its number. */
function posixIdentity(pidFile: string): string[] {
  const boot = '/proc/sys/kernel/random/boot_id'
  return [
    'identity=',
    `if [ -r ${boot} ] && [ -r "/proc/$$/stat" ]; then`,
    `  read -r boot < ${boot}`,
    '  read -r stat < "/proc/$$/stat"',
    '  set -- ${stat##*") "}',
    '  identity="$boot ${20}"',
    'fi',
    `printf '%s\\n%s\\n' "$$" "$identity" > ${quotePosixShell(pidFile)}`
  ]
}

function posixScript(
  command: readonly string[],
  progressFile: string,
  paths: UpdateRunPaths
): string {
  const progress = quotePosixShell(progressFile)
  const exit = quotePosixShell(paths.exit)
  const staged = quotePosixShell(`${paths.exit}.tmp`)
  return [
    '#!/bin/sh',
    // Ctrl+C stops the command, not the script that records how it ended.
    'trap : INT QUIT',
    ...posixIdentity(paths.pid),
    `printf '$ %s\\n' ${quotePosixShell(command.map(quotePosixShellUnlessPlain).join(' '))}`,
    command.map(quotePosixShell).join(' '),
    'code=$?',
    // Nobody may be watching: the tool can rewrite its file before Orca reads it.
    `if [ -f ${progress} ] && [ ! -L ${progress} ] && [ -O ${progress} ]; then`,
    // `-p` keeps the mode, which the reader checks.
    `  cp -p ${progress} ${quotePosixShell(paths.progress)}`,
    'fi',
    `printf '%s\\n' "$code" > ${staged} && mv -f ${staged} ${exit}`,
    'exit "$code"',
    ''
  ].join('\n')
}

function powerShellScript(
  command: readonly string[],
  progressFile: string,
  paths: UpdateRunPaths
): string {
  const progress = quotePowerShellLiteral(progressFile)
  const [program = '', ...args] = command
  const staged = quotePowerShellLiteral(`${paths.exit}.tmp`)
  return [
    getPowerShellEscapeNativeArgsFunction(),
    `Set-Content -LiteralPath ${quotePowerShellLiteral(paths.pid)} -Value $PID`,
    `$program = ${quotePowerShellLiteral(program)}`,
    `$arguments = @(${args.map(quotePowerShellLiteral).join(', ')})`,
    '$code = 1',
    'try {',
    '  $global:LASTEXITCODE = $null',
    '  $native = @(__OrcaEscapeNativeArgs $program $arguments)',
    '  & $program @native',
    '  $ok = $?',
    '  $code = if ($null -ne $LASTEXITCODE) { $LASTEXITCODE } elseif ($ok) { 0 } else { 1 }',
    '} catch { Write-Host $_ } finally {',
    `  $progress = Get-Item -Force -LiteralPath ${progress} -ErrorAction SilentlyContinue`,
    '  if ($progress -is [IO.FileInfo] -and -not ($progress.Attributes -band [IO.FileAttributes]::ReparsePoint)) {',
    `    Copy-Item -LiteralPath ${progress} -Destination ${quotePowerShellLiteral(paths.progress)} -ErrorAction SilentlyContinue`,
    '  }',
    `  Set-Content -LiteralPath ${staged} -Value $code`,
    `  Move-Item -Force -LiteralPath ${staged} -Destination ${quotePowerShellLiteral(paths.exit)}`,
    '}',
    'exit $code',
    ''
  ].join('\r\n')
}

export function updateRunScript(
  command: readonly string[],
  progressFile: string,
  paths: UpdateRunPaths,
  platform: NodeJS.Platform = process.platform
): string {
  // PowerShell 5.1 reads a script without a BOM as the ANSI code page.
  return platform === 'win32'
    ? `\ufeff${powerShellScript(command, progressFile, paths)}`
    : posixScript(command, progressFile, paths)
}

/** What the terminal types: only Orca's own script path, never the tool's words. */
export function updateRunTerminalCommand(
  script: string,
  platform: NodeJS.Platform = process.platform
): string {
  return platform === 'win32'
    ? `powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "${script}"`
    : `sh ${quotePosixShell(script)}`
}
