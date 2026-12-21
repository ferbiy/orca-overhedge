// Overhedge: upstream drops the sidecar's output, so "did not become ready: no runtime metadata"
// never says why Electron quit (sandbox, display, profile). Keep its exit and last stderr lines.
import type { spawnProcess } from '@orca/process-host'

const STDERR_TAIL_BYTES = 4096
const STDERR_TAIL_LINES = 4
const LINE_CHARS = 240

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
      .map((line) => line.trim().slice(0, LINE_CHARS))
      .filter(Boolean)
      .slice(-STDERR_TAIL_LINES)
    return [
      exit === null ? '' : ` (exit ${String(exit)})`,
      lines.length > 0 ? `; stderr: ${lines.join(' | ')}` : ''
    ].join('')
  }
}
