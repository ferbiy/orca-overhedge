// Overhedge: `/export` for a Claude chat. Orca writes the conversation as plain text from the chat's
// journal (the same read and per-message format a hand-off to another agent uses), so it works
// whether or not Claude runs. Save writes one new file in the chat's folder; it never replaces one.
import { isAbsolute, join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import type { NativeChatMessage } from '../../shared/native-chat/native-chat-types'
import { formatWorkerTranscriptMessage } from '../../shared/native-chat/transcript/worker-transcript-text'
import {
  OVERHEDGE_CLAUDE_EXPORT_NAME_MAX,
  type OverhedgeClaudeExport
} from '../../shared/rpc-contract/overhedge-claude-export-params'
import { errorMessage } from '../../shared/errors/error-message'

/** Larger exports are saved, not sent to the panel for Copy. */
export const CLAUDE_EXPORT_TEXT_MAX_BYTES = 2 * 1024 * 1024

const SLUG_MAX = 50

export type ClaudeExportFacts = {
  sessionId: string
  messages: readonly NativeChatMessage[]
  shortened: number
  truncated: boolean
  cwd?: string
  now: Date
}

function counted(message: NativeChatMessage): boolean {
  return message.role === 'user' || message.role === 'assistant'
}

function firstText(messages: readonly NativeChatMessage[]): string {
  for (const message of messages) {
    if (message.role !== 'user') {
      continue
    }
    for (const block of message.blocks) {
      if (block.type === 'text' && block.text.trim()) {
        return block.text
      }
    }
  }
  return ''
}

/** `2026-12-06-fix-the-login-page.txt`, as Claude Code names its exports. */
export function claudeExportFileName(messages: readonly NativeChatMessage[], now: Date): string {
  const slug = firstText(messages)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, SLUG_MAX)
    .replace(/^-+|-+$/g, '')
  return `${now.toISOString().slice(0, 10)}-${slug || 'conversation'}.txt`
}

export function claudeExportText(facts: ClaudeExportFacts): string {
  const header = [
    `Claude chat exported from Orca on ${facts.now.toISOString()}`,
    ...(facts.cwd ? [`Folder: ${facts.cwd}`] : []),
    ...(facts.truncated ? ['The oldest part of this chat is left out.'] : []),
    ...(facts.shortened > 0
      ? [`${facts.shortened} long tool output(s) are shortened to their start and end.`]
      : [])
  ]
  const body = facts.messages
    .flatMap((message) => formatWorkerTranscriptMessage(message) ?? [])
    .filter((text) => text.trim())
  return `${[header.join('\n'), ...body].join('\n\n')}\n`
}

export function claudeExportPreview(facts: ClaudeExportFacts): OverhedgeClaudeExport {
  const text = claudeExportText(facts)
  const bytes = Buffer.byteLength(text, 'utf8')
  return {
    sessionId: facts.sessionId,
    ...(facts.cwd ? { cwd: facts.cwd } : {}),
    messages: facts.messages.filter(counted).length,
    bytes,
    shortened: facts.shortened,
    truncated: facts.truncated,
    fileName: claudeExportFileName(facts.messages, facts.now),
    ...(bytes <= CLAUDE_EXPORT_TEXT_MAX_BYTES ? { text } : {})
  }
}

/** A plain file name in the chat's folder, `.txt` added when it has no extension; null if unsafe. */
export function claudeExportName(raw: string): string | null {
  const name = raw.trim()
  if (
    !name ||
    name.length > OVERHEDGE_CLAUDE_EXPORT_NAME_MAX ||
    /[/\\:]/.test(name) ||
    name.includes(String.fromCharCode(0)) ||
    name.startsWith('.')
  ) {
    return null
  }
  return /\.[a-z0-9]{1,8}$/i.test(name) ? name : `${name}.txt`
}

export type ClaudeExportWrite = (path: string, text: string) => Promise<void>

/** Writes a new file only (`wx`): an existing file of that name is never replaced. */
export const writeNewClaudeExport: ClaudeExportWrite = (path, text) =>
  writeFile(path, text, { encoding: 'utf8', flag: 'wx', mode: 0o644 })

export async function saveClaudeExport(
  facts: ClaudeExportFacts,
  rawName: string | undefined,
  write: ClaudeExportWrite = writeNewClaudeExport
): Promise<OverhedgeClaudeExport> {
  const preview = claudeExportPreview(facts)
  const refuse = (message: string): OverhedgeClaudeExport => ({
    ...preview,
    refused: true,
    message
  })
  if (!facts.cwd || !isAbsolute(facts.cwd)) {
    return refuse('This chat has no folder to save in. Use Copy instead.')
  }
  if (preview.messages === 0) {
    return refuse('This chat has no messages to export yet.')
  }
  const name = claudeExportName(rawName ?? preview.fileName)
  if (!name) {
    return refuse('Give a plain file name, without folders, such as chat.txt.')
  }
  const path = join(facts.cwd, name)
  const text = claudeExportText(facts)
  try {
    await write(path, text)
  } catch (error) {
    const code =
      error !== null && typeof error === 'object' && 'code' in error ? error.code : undefined
    return refuse(
      code === 'EEXIST'
        ? `${name} already exists in this chat's folder. Pick another name.`
        : `Orca could not save ${name}: ${errorMessage(error)}`
    )
  }
  return { ...preview, savedPath: path, message: `Saved this conversation to ${path}.` }
}

/** The row `/export` gets where no panel opens (the phone, an older desktop). */
export function claudeExportLine(result: OverhedgeClaudeExport): string {
  if (result.message) {
    return result.message
  }
  return `This conversation has ${result.messages} messages. Send /export <file name> to save it as a text file in this chat's folder; on the desktop, /export opens Copy and Save.`
}
