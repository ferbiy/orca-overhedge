// Overhedge: upstream (#76632) puts the sidecar's raw stderr tail in its start failure, which lands
// in the journal. Keep the last lines, with URLs cut to their origin and token-like runs masked;
// upstream already caps the tail's length.
const STDERR_TAIL_LINES = 4

const URL_PATTERN = /\b([a-z][a-z0-9+.-]*:\/\/)([^\s/?#'"]*)[^\s'"]*/giu
const TOKEN_PATTERN = /[A-Za-z0-9+/_=-]{24,}/gu

/** One repeated character (a ruler line, padding) is no token. */
function maskToken(run: string): string {
  return new Set(run).size > 1 ? '<redacted>' : run
}

function sanitizeSidecarStderrLine(line: string): string {
  return line
    .replace(URL_PATTERN, (_url, scheme: string, authority: string) => {
      const host = authority.slice(authority.lastIndexOf('@') + 1)
      return `${scheme}${host}/<redacted>`
    })
    .replace(TOKEN_PATTERN, maskToken)
}

export function sanitizeSidecarStderr(stderr: string): string {
  return stderr
    .split(/\r?\n/u)
    .map((line) => sanitizeSidecarStderrLine(line.trim()))
    .filter(Boolean)
    .slice(-STDERR_TAIL_LINES)
    .join(' | ')
}
