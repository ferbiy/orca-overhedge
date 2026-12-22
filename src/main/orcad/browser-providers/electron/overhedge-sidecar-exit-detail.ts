// Overhedge: upstream drops the sidecar's output, so "did not become ready: no runtime metadata"
// never says why Electron quit (sandbox, display, profile). Keep its exit and last stderr lines,
// with URLs cut to their origin and token-like runs masked, since they land in the journal.
import type { spawnProcess } from '@orca/process-host'

const STDERR_TAIL_BYTES = 4096
const STDERR_TAIL_LINES = 4
const LINE_CHARS = 240

const URL_PATTERN = /\b([a-z][a-z0-9+.-]*:\/\/)([^\s/?#'"]*)[^\s'"]*/giu
const TOKEN_PATTERN = /[A-Za-z0-9+/_=-]{24,}/gu

export function sanitizeSidecarStderrLine(line: string): string {
  return line
    .replace(URL_PATTERN, (_url, scheme: string, authority: string) => {
      const host = authority.slice(authority.lastIndexOf('@') + 1)
      return `${scheme}${host}/<redacted>`
    })
    .replace(TOKEN_PATTERN, '<redacted>')
}

export function drainSidecarOutput(child: ReturnType<typeof spawnProcess>): () => string {
  let tail = ''
  child.stdout?.on('error', () => undefined)
  child.stdout?.resume()
  child.stderr?.on('error', () => undefined)
  child.stderr?.on('data', (chunk: Buffer | string) => {
    tail = (tail + String(chunk)).slice(-STDERR_TAIL_BYTES)
  })
  return () => {
    const exit = child.exitCode ?? child.signalCode
    const lines = tail
      .split(/\r?\n/u)
      .map((line) => sanitizeSidecarStderrLine(line.trim()).slice(0, LINE_CHARS))
      .filter(Boolean)
      .slice(-STDERR_TAIL_LINES)
    return [
      exit === null ? '' : ` (exit ${String(exit)})`,
      lines.length > 0 ? `; stderr: ${lines.join(' | ')}` : ''
    ].join('')
  }
}
