// Overhedge: reads the open-chat notes a sent message ends with, so the person's own bubble can draw
// each mention as a chip instead of the agent's routing hint. See OVERHEDGE.md, "Open-chat mention
// chips". The sent text is never changed: the agent, the CLI, mobile and older builds keep it.
//
// The note is `openChatReferenceNote`'s line; messages sent before this change have the same shape,
// so no marker is needed. A line that does not parse is left as text.
import { z } from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'

/** One open chat a sent message mentions, as its note describes it. */
export type OpenChatMention = {
  /** The pill's label as the note spells it (the user's name for the chat, numbered on a clash). */
  label: string
  /** `orca_session_id:<id>` for a chat, `term_...` for an agent terminal. */
  address: string
  /** `Claude chat`, `Codex terminal`, ... */
  kindLabel: string
  terminal: boolean
  workspace: string | null
  /** Where the chat runs, seen from the chat that sent the message: its own host, or a paired
   *  server by name (with the `--on` selector the note's `--to` carries). */
  host: { kind: 'sender' } | { kind: 'paired'; label: string; selector: string | null }
}

export type OpenChatMentionText = {
  /** The message without its open-chat notes, each mention in the body replaced by its marker. */
  text: string
  mentions: OpenChatMention[]
}

// Private-use marks around the mention's index; the markdown plugin draws them as the chip.
export const MENTION_OPEN = '\uE000'
export const MENTION_CLOSE = '\uE001'
export const MENTION_MARKER = /\uE000(\d+)\uE001/g

const QUOTED = String.raw`"((?:[^"\\]|\\.)*)"`
const NOTE = new RegExp(
  String.raw`^\[Orca chat ${QUOTED} \(([^"()]+?)(?: in workspace ${QUOTED})? on (?:the paired Orca server (.+?)|this machine)\): (\S+) — message it with orca chat send --to "([^"]+)" --subject "<topic>" --body "<message>"(?:; while its Claude runs it is also the Claude Code session ${QUOTED} here, so SendMessage to ${QUOTED} reaches it too)?\]$`
)
// Upstream's crew note: kept as text, but it may sit among the open-chat notes.
const CREW_NOTE = /^\[Orca agent "(?:[^"\\]|\\.)*": \S+ — message it with orca orchestration send /

function unescaped(text: string): string {
  return text.replace(/\\(.)/g, '$1')
}

function parseNote(line: string): { framed: string; mention: OpenChatMention } | null {
  const match = NOTE.exec(line)
  if (!match) {
    return null
  }
  const [, framed, kindLabel, workspace, pairedHost, address, to] = match
  if (to !== address && !to.startsWith(`${address}@`)) {
    return null
  }
  const selector = to === address ? null : to.slice(address.length + 1)
  return {
    framed,
    mention: {
      label: unescaped(framed),
      address,
      kindLabel,
      terminal: address.startsWith('term_'),
      workspace: workspace === undefined ? null : unescaped(workspace),
      host:
        pairedHost === undefined
          ? { kind: 'sender' }
          : { kind: 'paired', label: pairedHost, selector }
    }
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** The message with its open-chat notes read out, or null when it has none (it then draws as is). */
export function parseOpenChatMentionText(message: string): OpenChatMentionText | null {
  if (!message.includes('[Orca chat "')) {
    return null
  }
  const lines = message.trimEnd().split('\n')
  let start = lines.length
  while (start > 0 && (NOTE.test(lines[start - 1]) || CREW_NOTE.test(lines[start - 1]))) {
    start--
  }
  // The notes follow the body after one empty line, as the composer sends them.
  if (start === lines.length || start < 2 || lines[start - 1] !== '') {
    return null
  }
  const notes = lines.slice(start)
  const parsed = notes.map(parseNote)
  const mentions = parsed.flatMap((note) => (note ? [note.mention] : []))
  if (mentions.length === 0) {
    return null
  }
  const kept = notes.filter((_, index) => !parsed[index])
  let body = lines.slice(0, start - 1).join('\n')
  // Longest label first, so `@paper (1)` wins over a `@paper` that prefixes it.
  const tokens = parsed
    .flatMap((note) => (note ? [note.framed] : []))
    .map((framed, index) => ({ framed, index }))
    .sort((a, b) => b.framed.length - a.framed.length)
  const pattern = new RegExp(tokens.map(({ framed }) => `@${escapeRegExp(framed)}`).join('|'), 'g')
  const indexByToken = new Map(tokens.map(({ framed, index }) => [`@${framed}`, index]))
  let found = false
  body = body.replace(pattern, (token) => {
    found = true
    return `${MENTION_OPEN}${indexByToken.get(token)}${MENTION_CLOSE}`
  })
  // A note whose mention the body no longer spells still shows: as chips after the text.
  const shown = new Set([...body.matchAll(MENTION_MARKER)].map((match) => Number(match[1])))
  const orphans = mentions
    .map((_, index) => index)
    .filter((index) => !shown.has(index))
    .map((index) => `${MENTION_OPEN}${index}${MENTION_CLOSE}`)
  if (orphans.length > 0) {
    body = `${body}${found || body.trim() ? '\n\n' : ''}${orphans.join(' ')}`
  }
  return {
    text: kept.length > 0 ? `${body}\n\n${kept.join('\n')}` : body,
    mentions
  }
}

/** The tooltip's facts line: `Claude chat · FUTURE · this Mac`. */
export function openChatMentionFacts(mention: OpenChatMention, hostLabel: string): string {
  return [mention.kindLabel, mention.workspace, hostLabel].filter(Boolean).join(' · ')
}

/** What a drawn chip carries: the mention and the transport of the chat the message was sent in. */
export type OpenChatMentionChipFacts = {
  mention: OpenChatMention
  /** `local`, or the paired server's environment id; null when the sending chat's host is unknown. */
  sender: string | null
}

// A chip mark: the facts as base64 JSON, which no markdown syntax reads into.
export const CHIP_MARK = /\uE000([A-Za-z0-9+/=]+)\uE001/g

function toBase64(text: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

function fromBase64(text: string): string {
  const binary = atob(text)
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))
}

/** A person's message as their bubble draws it: open-chat notes become chip marks the markdown
 *  extension draws (`withOverhedgeOpenChatMentions`). Any other message comes back unchanged. */
export function openChatMentionMarkdown(
  message: string,
  sender?: { kind: 'local' } | { kind: 'environment'; environmentId: string } | null
): string {
  const parsed = parseOpenChatMentionText(message)
  if (!parsed) {
    return message
  }
  const senderKey = !sender ? null : sender.kind === 'local' ? 'local' : sender.environmentId
  return parsed.text.replace(MENTION_MARKER, (_, index: string) => {
    const facts: OpenChatMentionChipFacts = {
      mention: parsed.mentions[Number(index)],
      sender: senderKey
    }
    return `${MENTION_OPEN}${toBase64(JSON.stringify(facts))}${MENTION_CLOSE}`
  })
}

const chipFacts = lazyZodSchema(() =>
  z.object({
    mention: z.object({
      label: z.string(),
      address: z.string().min(1),
      kindLabel: z.string(),
      terminal: z.boolean(),
      workspace: z.string().nullable(),
      host: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('sender') }),
        z.object({ kind: z.literal('paired'), label: z.string(), selector: z.string().nullable() })
      ])
    }),
    sender: z.string().nullable()
  })
)

/** The facts a chip mark carries; null for a mark that does not read. */
export function readOpenChatMentionMark(mark: string): OpenChatMentionChipFacts | null {
  let raw: unknown
  try {
    raw = JSON.parse(fromBase64(mark))
  } catch {
    return null
  }
  const parsed = chipFacts.safeParse(raw)
  return parsed.success ? parsed.data : null
}
