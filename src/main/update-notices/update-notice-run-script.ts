// A run's exit code goes to a file from the terminal itself, so it survives an Orca restart meanwhile.
import {
  quotePosixShell,
  quotePosixShellUnlessPlain
} from '../../shared/shell/launch/shell-argument-quoting'
import {
  getPowerShellEscapeNativeArgsFunction,
  quotePowerShellLiteral
} from '../../shared/shell/launch/powershell-native-argument'

export type UpdateRunPaths = { script: string; pid: string; exit: string }

function posixScript(command: readonly string[], paths: UpdateRunPaths): string {
  const exit = quotePosixShell(paths.exit)
  const staged = quotePosixShell(`${paths.exit}.tmp`)
  return [
    '#!/bin/sh',
    // Ctrl+C stops the command, not the script that records how it ended.
    'trap : INT QUIT',
    `printf '%s\\n' "$$" > ${quotePosixShell(paths.pid)}`,
    `printf '$ %s\\n' ${quotePosixShell(command.map(quotePosixShellUnlessPlain).join(' '))}`,
    command.map(quotePosixShell).join(' '),
    'code=$?',
    `printf '%s\\n' "$code" > ${staged} && mv -f ${staged} ${exit}`,
    'exit "$code"',
    ''
  ].join('\n')
}

function powerShellScript(command: readonly string[], paths: UpdateRunPaths): string {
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
    `  Set-Content -LiteralPath ${staged} -Value $code`,
    `  Move-Item -Force -LiteralPath ${staged} -Destination ${quotePowerShellLiteral(paths.exit)}`,
    '}',
    'exit $code',
    ''
  ].join('\r\n')
}

export function updateRunScript(
  command: readonly string[],
  paths: UpdateRunPaths,
  platform: NodeJS.Platform = process.platform
): string {
  // PowerShell 5.1 reads a script without a BOM as the ANSI code page.
  return platform === 'win32'
    ? `\ufeff${powerShellScript(command, paths)}`
    : posixScript(command, paths)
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
