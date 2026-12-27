// Overhedge: the decision guidance reaches every native (structured) Claude chat, not only bots.
// claudeBotSessionOptions is called unconditionally by claudeStructuredLaunchPart
// (src/main/claude/structured/launch/claude-structured-launch-resolution.ts), the launch part of
// the single structured Claude adapter (structured-agent-runtime-registrations.ts,
// createClaudeAdapter); "Bot" in its name only means it also adds a bot's tools when there are any.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { claudeBotSessionOptions } from '../claude/structured/launch/claude-bot-session-options'
import { SessionMcpTools } from '../mcp-servers/session-mcp-tools'
import { NO_LINKED_SKILLS } from '../native-chat/native-chat-skill-roots'
import { CLAUDE_DECISION_INSTRUCTIONS } from './claude-decision-instructions'

const NOT_REFUSED = {
  refused: { envToDelete: [], mcpConfig: false },
  mcpServersDelivery: 'argv' as const
}

function appended(options: Awaited<ReturnType<typeof claudeBotSessionOptions>>): string | null {
  const prompt = options.systemPrompt
  return prompt && typeof prompt === 'object' && 'append' in prompt ? (prompt.append ?? null) : null
}

describe('decision guidance in structured Claude launches', () => {
  it('reaches an ordinary chat with no instructions of its own, no bot and no tools', async () => {
    const options = await claudeBotSessionOptions(
      { instructions: async () => null },
      NO_LINKED_SKILLS,
      SessionMcpTools.none,
      NOT_REFUSED
    )
    expect(options.systemPrompt).toEqual({
      type: 'preset',
      preset: 'claude_code',
      append: CLAUDE_DECISION_INSTRUCTIONS
    })
  })

  it("follows a chat's own instructions (a coordinator's or worker's Orca guidance)", async () => {
    const options = await claudeBotSessionOptions(
      { instructions: async () => 'Orca coordinator guidance.' },
      NO_LINKED_SKILLS,
      SessionMcpTools.none,
      NOT_REFUSED
    )
    expect(appended(options)).toBe(`Orca coordinator guidance.\n\n${CLAUDE_DECISION_INSTRUCTIONS}`)
  })

  it('is applied by the one Claude structured launch part, for every session', () => {
    const resolution = readFileSync(
      join(__dirname, '../claude/structured/launch/claude-structured-launch-resolution.ts'),
      'utf8'
    )
    // Spread into the launch options without any condition around it.
    expect(resolution).toMatch(
      /\n {10}\.\.\.\(await claudeBotSessionOptions\(basis, linked\.projects, delivered, flags\)\),\n/
    )
    const registrations = readFileSync(
      join(
        __dirname,
        '../runtime/agent-session/installation/structured-agent-runtime-registrations.ts'
      ),
      'utf8'
    )
    expect(registrations.match(/claudeStructuredLaunchPart\(/g)).toHaveLength(1)
  })
})
