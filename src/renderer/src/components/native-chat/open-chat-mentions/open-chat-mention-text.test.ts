import { describe, expect, it } from 'vitest'
import { openChatReferenceNote, encodeOpenChatHostKey } from './open-chat-reference'
import {
  CHIP_MARK,
  openChatMentionFacts,
  openChatMentionMarkdown,
  parseOpenChatMentionText,
  readOpenChatMentionMark
} from './open-chat-mention-text'
import {
  findOpenChatMentionTab,
  openChatMentionHost,
  openChatMentionSessionId
} from './open-chat-mention-target'

// A message sent before the chips existed, exactly as the founder's transcript holds it.
const OLD =
  'це ти сам придумав чи тобі @video так сказав?\n\n' +
  '[Orca chat "video" (Claude chat in workspace "FUTURE" on this machine): ' +
  'orca_session_id:claude_d23d5ddc_ba04_4cbb_9b74_56f1f6d63d47 — message it with orca chat send ' +
  '--to "orca_session_id:claude_d23d5ddc_ba04_4cbb_9b74_56f1f6d63d47" --subject "<topic>" ' +
  '--body "<message>"; while its Claude runs it is also the Claude Code session "video" here, ' +
  'so SendMessage to "video" reaches it too]'

const note = (label: string, address: string, facts: Parameters<typeof encodeOpenChatHostKey>[0]) =>
  openChatReferenceNote(label, { address, hostKey: encodeOpenChatHostKey(facts) })!

const SERVER = {
  host: 'runtime:e1',
  on: 'orca-ide',
  hostLabel: 'orca-ide',
  workspace: 'maestro',
  kind: 'chat' as const,
  agent: 'claude'
}

describe('open chat mention text', () => {
  it('reads an old message by its shape and drops the hint from the body', () => {
    const parsed = parseOpenChatMentionText(OLD)!
    expect(parsed.text).toBe('це ти сам придумав чи тобі 0 так сказав?')
    expect(parsed.mentions).toEqual([
      {
        label: 'video',
        address: 'orca_session_id:claude_d23d5ddc_ba04_4cbb_9b74_56f1f6d63d47',
        kindLabel: 'Claude chat',
        terminal: false,
        workspace: 'FUTURE',
        host: { kind: 'sender' }
      }
    ])
  })

  it('reads what the composer sends now: two chats, a server one and a terminal', () => {
    const message = [
      'ask @MAESTRO and @paper (2) to compare @src/main/index.ts',
      '',
      note('MAESTRO', 'orca_session_id:claude_594cc7a4', SERVER),
      note('paper (2)', 'term_abc', {
        host: 'local',
        hostLabel: 'this Mac',
        workspace: '',
        kind: 'terminal',
        agent: 'claude'
      })
    ].join('\n')
    const parsed = parseOpenChatMentionText(message)!
    expect(parsed.text).toBe('ask 0 and 1 to compare @src/main/index.ts')
    expect(parsed.mentions[0]).toMatchObject({
      label: 'MAESTRO',
      workspace: 'maestro',
      host: { kind: 'paired', label: 'orca-ide', selector: 'orca-ide' }
    })
    expect(parsed.mentions[1]).toMatchObject({
      label: 'paper (2)',
      kindLabel: 'Claude terminal',
      terminal: true,
      workspace: null,
      host: { kind: 'sender' }
    })
  })

  it('unescapes quoted labels and prefers the longest label', () => {
    const facts = {
      host: 'local',
      hostLabel: 'this Mac',
      workspace: 'a "b"',
      kind: 'chat' as const,
      agent: null
    }
    const message = [
      '@x \\"y\\" then @x',
      '',
      note('x \\"y\\"', 'orca_session_id:chat-1', facts),
      note('x', 'orca_session_id:chat-2', facts)
    ].join('\n')
    const parsed = parseOpenChatMentionText(message)!
    expect(parsed.text).toBe('0 then 1')
    expect(parsed.mentions.map((mention) => mention.label)).toEqual(['x "y"', 'x'])
    expect(parsed.mentions[0].workspace).toBe('a "b"')
    expect(parsed.mentions[0].kindLabel).toBe('chat')
  })

  it("keeps upstream's crew notes as text and shows a mention the body lost after it", () => {
    const message = [
      'hello',
      '',
      '[Orca agent "lead": run:abc — message it with orca orchestration send --to run:abc --subject "<topic>" --body "<message>"]',
      note('gone', 'orca_session_id:chat-9', SERVER)
    ].join('\n')
    const parsed = parseOpenChatMentionText(message)!
    expect(parsed.text).toBe(
      'hello\n\n0\n\n[Orca agent "lead": run:abc — message it with orca orchestration send --to run:abc --subject "<topic>" --body "<message>"]'
    )
  })

  it('leaves anything that does not parse as text', () => {
    expect(parseOpenChatMentionText('just words')).toBeNull()
    // A note-like line in the middle of a message is the person's text.
    expect(parseOpenChatMentionText(`${OLD}\nand more`)).toBeNull()
    // No empty line before the notes: not what the composer sends.
    expect(parseOpenChatMentionText(OLD.replace('\n\n', '\n'))).toBeNull()
    // A changed shape (`--to` naming another chat) stays text.
    expect(
      parseOpenChatMentionText(
        OLD.replace('--to "orca_session_id:claude_d23d', '--to "orca_session_id:claude_ffff')
      )
    ).toBeNull()
    expect(openChatMentionMarkdown('plain **text**')).toBe('plain **text**')
  })

  it('carries each mention and the sending host in its chip mark', () => {
    const drawn = openChatMentionMarkdown(OLD, { kind: 'environment', environmentId: 'e1' })
    const marks = [...drawn.matchAll(CHIP_MARK)]
    expect(marks).toHaveLength(1)
    expect(drawn.startsWith('це ти сам придумав чи тобі ')).toBe(true)
    expect(drawn).not.toContain('orca chat send')
    const facts = readOpenChatMentionMark(marks[0][1])!
    expect(facts.sender).toBe('e1')
    expect(facts.mention.label).toBe('video')
    expect(readOpenChatMentionMark('bm9wZQ==')).toBeNull()
    expect(readOpenChatMentionMark('***')).toBeNull()
  })
})

describe('open chat mention chip facts and target', () => {
  const mention = parseOpenChatMentionText(OLD)!.mentions[0]
  const environments = [{ id: 'e1', name: 'orca-ide' }]

  it('names the host as this window knows it', () => {
    expect(openChatMentionHost(mention, { kind: 'local' }, environments, 'this Mac')).toEqual({
      label: 'this Mac',
      target: { kind: 'local' }
    })
    // Sent in a chat on the server: "this machine" is the server.
    expect(
      openChatMentionHost(
        mention,
        { kind: 'environment', environmentId: 'e1' },
        environments,
        'this Mac'
      )
    ).toEqual({ label: 'orca-ide', target: { kind: 'environment', environmentId: 'e1' } })
    expect(openChatMentionFacts(mention, 'this Mac')).toBe('Claude chat · FUTURE · this Mac')
  })

  it('reaches a paired server by its name or selector, and not one this window lacks', () => {
    const paired = {
      ...mention,
      host: { kind: 'paired' as const, label: 'gpu-box', selector: 'e1' }
    }
    expect(openChatMentionHost(paired, null, environments, 'this Mac').target).toEqual({
      kind: 'environment',
      environmentId: 'e1'
    })
    const unknown = { ...mention, host: { kind: 'paired' as const, label: 'far', selector: null } }
    expect(openChatMentionHost(unknown, null, environments, 'this Mac')).toEqual({
      label: 'far',
      target: null
    })
  })

  it('opens the open tab of the chat on its host only', () => {
    const sessionId = openChatMentionSessionId(mention)!
    expect(sessionId).toBe('claude_d23d5ddc_ba04_4cbb_9b74_56f1f6d63d47')
    expect(openChatMentionSessionId({ ...mention, terminal: true, address: 'term_x' })).toBeNull()
    const tab = (
      id: string,
      worktreeId: string,
      entityId: string,
      contentType = 'agent-session'
    ) => ({
      id,
      worktreeId,
      entityId,
      contentType
    })
    const tabs = {
      w1: [tab('t1', 'w1', sessionId, 'terminal'), tab('t2', 'w1', 'other')],
      w2: [tab('t3', 'w2', sessionId)],
      w3: [tab('t4', 'w3', sessionId)]
    }
    expect(
      findOpenChatMentionTab(tabs, sessionId, (candidate) => candidate.worktreeId === 'w3')?.id
    ).toBe('t4')
    expect(findOpenChatMentionTab(tabs, sessionId, () => false)).toBeNull()
  })
})
