// Overhedge: every fork addition to the native chat markdown extension (document variant), so
// `NativeChatMarkdown.tsx` keeps a single import. See OVERHEDGE.md, "Decision cards and bar" and
// "Open-chat mention chips".
import type { CommentMarkdownExtension } from '@/components/comment-markdown/CommentMarkdown'
import { withOverhedgeDecisions } from '../decisions/decision-markdown-extension'
import { withOverhedgeOpenChatMentions } from '../../native-chat/open-chat-mentions/open-chat-mention-markdown'

export function withOverhedgeMarkdown(
  extension: CommentMarkdownExtension
): CommentMarkdownExtension {
  return withOverhedgeOpenChatMentions(withOverhedgeDecisions(extension))
}
