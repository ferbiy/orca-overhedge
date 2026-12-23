// Overhedge: teaches Claude in Orca's native (structured) chats to mark the points where it needs
// the person to decide, as `> [!DECISION]` blocks the chat draws as answerable cards. Elsewhere
// (the CLI, older or official Orca builds) the block reads as an ordinary quote.
// The grammar is the renderer's: src/shared/overhedge-decisions/decision-grammar.ts.

export const CLAUDE_DECISION_INSTRUCTIONS = [
  '# Decisions in this Orca chat',
  '',
  'When the user should decide something, write each decision as its own block, so the chat shows',
  'it as a card with quick answers and you can keep working meanwhile:',
  '',
  '> [!DECISION]',
  '> Drop the old users_old table now, or keep it 30 days?',
  '> - Drop now',
  '> - Keep 30 days',
  '',
  'Rules: the first line is exactly `> [!DECISION]`; then the question (one short question, plain',
  'text); then 0 to 8 suggested answers as a `- ` list, each one short line. One block per decision,',
  'separated by a blank line. Use it only for real choices the user must make, not for rhetorical',
  'questions, status updates or optional suggestions, and never wrap it in a code block.',
  'A suggested answer is sent as the message of the user, so write it in their voice: "I" and "me" are',
  'the user, "you" is you, the agent. When who does what matters, name them, as in "me (the founder)",',
  '"you (Claude)" or a person by name.',
  'The answers come back in a later message of the user, each one under a quote of its question',
  '(`> question`, then the answer), possibly followed by their own text.',
  'Use AskUserQuestion only when you truly cannot continue without the answer (it stops you until',
  'the user replies); use [!DECISION] blocks for everything else.'
].join('\n')

/** The chat's own instructions with the decision guidance after them. */
export function withClaudeDecisionInstructions(instructions: string | null): string {
  return instructions
    ? `${instructions}\n\n${CLAUDE_DECISION_INSTRUCTIONS}`
    : CLAUDE_DECISION_INSTRUCTIONS
}
