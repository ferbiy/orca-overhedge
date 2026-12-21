// Overhedge: one line of an orchestrator's chat as a teammate may see it. Kept apart from
// team-chat-facts.ts so the team status path does not load the decision grammar (and remark) into
// the runtime's static graph. See OVERHEDGE.md, "Team orchestrators".
import { TEAM_LIMITS } from './team-contract'

// Credentials and contact details a summary line might quote: never passed on.
const SECRET_PATTERNS: readonly RegExp[] = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /\b(?:sk|pk|rk|oxk|ghp|gho|ghs|ghu|github_pat|xox[abposr]|glpat|AKIA|ASIA)[-_A-Za-z0-9]{8,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
  /\b[A-Fa-f0-9]{32,}\b/g,
  /\b[A-Za-z0-9+/_-]{40,}={0,2}/g
]
const CONTROL = new RegExp(
  String.raw`[\u0000-\u001F\u007F-\u009F\u200E\u200F\u2028-\u202E\u2066-\u2069\uFEFF]`,
  'g'
)

/** One line, control and bidi characters gone, secrets masked, at most `max` characters. */
export function teamSafeLine(text: string, max: number = TEAM_LIMITS.maxLineChars): string {
  let line = text.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()
  for (const pattern of SECRET_PATTERNS) {
    line = line.replace(pattern, '[hidden]')
  }
  return line.length > max ? `${line.slice(0, max - 3).trimEnd()}...` : line
}
