import { markdownPlainText } from '../markdown/markdown-plain-text'
import type { NativeChatBlock } from '../native-chat/native-chat-types'
import { withoutNativeChatVisualDirectiveLines } from '../native-chat/visuals/native-chat-visual-directive'
import { MESSAGE_BOOKMARK_LIMITS } from './message-bookmark-contract'

const FENCE = /^\s*(?:```|~~~)/
const QUOTE = /^\s*>/

function firstPlainLine(lines: readonly string[]): string {
  for (const line of lines) {
    const plain = FENCE.test(line) ? '' : markdownPlainText(line)
    if (plain) {
      return plain
    }
  }
  return ''
}

/** The message's first line as plain words. A reply opens with the quote it answers, so own words win. */
export function messageBookmarkPreview(blocks: readonly NativeChatBlock[]): string {
  const text = blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')
  const lines = withoutNativeChatVisualDirectiveLines(text).split(/\r?\n/)
  const line = firstPlainLine(lines.filter((entry) => !QUOTE.test(entry))) || firstPlainLine(lines)
  const characters = Array.from(line)
  return characters.length <= MESSAGE_BOOKMARK_LIMITS.preview
    ? line
    : `${characters
        .slice(0, MESSAGE_BOOKMARK_LIMITS.preview - 1)
        .join('')
        .trimEnd()}\u2026`
}
