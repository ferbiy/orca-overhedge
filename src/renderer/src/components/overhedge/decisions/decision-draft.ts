// Overhedge: the answer lines a decision card writes into the composer draft (`1. Drop now`), one
// per decision number. Pure text functions; the draft store is written in use-decision-draft.ts.

const ANSWER_LINE = /^[ \t]*(\d{1,3})[.)][ \t]+(\S.*)?$/

/** The line `N. <answer>`. */
export function decisionAnswerLine(number: number, answer: string): string {
  return `${number}. ${answer.replace(/\s+/g, ' ').trim()}`
}

function answerLineIndex(lines: readonly string[], number: number): number {
  return lines.findIndex((line) => Number(ANSWER_LINE.exec(line)?.[1]) === number)
}

function appendLine(draft: string, line: string): string {
  // Blank lines at the end go; a last line's own trailing space (an empty `2. `) stays.
  const kept = draft.replace(/(?:\n[ \t]*)+$/, '')
  if (!kept.trim()) {
    return line
  }
  return `${kept}\n${line}`
}

/** The draft with decision `number` answered: its line replaced, or a new line at the end. */
export function withDecisionAnswer(draft: string, number: number, answer: string): string {
  const line = decisionAnswerLine(number, answer)
  const lines = draft.split('\n')
  const index = answerLineIndex(lines, number)
  if (index === -1) {
    return appendLine(draft, line)
  }
  lines[index] = line
  return lines.join('\n')
}

/** "Other…": the draft with an empty `N. ` line at its end to type into. A line already there for
 *  that decision is kept as it is. */
export function withDecisionPrompt(draft: string, number: number): string {
  return answerLineIndex(draft.split('\n'), number) === -1
    ? appendLine(draft, `${number}. `)
    : draft
}

/** The decision numbers the draft already answers (a line `N. <something>`). */
export function answeredDecisionNumbers(draft: string): ReadonlySet<number> {
  const answered = new Set<number>()
  for (const line of draft.split('\n')) {
    const match = ANSWER_LINE.exec(line)
    if (match?.[2]?.trim()) {
      answered.add(Number(match[1]))
    }
  }
  return answered
}

/** The answer text the draft holds for decision `number`, if any. */
export function decisionAnswerInDraft(draft: string, number: number): string | null {
  for (const line of draft.split('\n')) {
    const match = ANSWER_LINE.exec(line)
    if (match && Number(match[1]) === number && match[2]?.trim()) {
      return match[2].trim()
    }
  }
  return null
}
