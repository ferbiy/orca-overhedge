// Overhedge: draws the open-chat mention marks of a person's own message as chips. See OVERHEDGE.md,
// "Open-chat mention chips". The marks exist only where `openChatMentionMarkdown` put them (the
// person's own bubble), so every other markdown in the app is untouched.
import type { ComponentPropsWithoutRef, ComponentType } from 'react'
import type { ExtraProps } from 'react-markdown'
import type { CommentMarkdownExtension } from '@/components/comment-markdown/CommentMarkdown'
import { CHIP_MARK, readOpenChatMentionMark } from './open-chat-mention-text'
import { OpenChatMentionChip } from './OpenChatMentionChip'

// Hast property sanitize must let through to the span renderer.
const PROPERTY = 'dataOrcaOpenChat'
const SKIPPED = new Set(['code', 'html', 'math'])

type MarkdownNode = {
  type: string
  value?: string
  data?: { hName?: string; hProperties?: Record<string, string> }
  children?: MarkdownNode[]
}

function chipNode(mark: string): MarkdownNode {
  return { type: 'text', value: '', data: { hName: 'span', hProperties: { [PROPERTY]: mark } } }
}

/** Splits text at the marks: each becomes a span the chip renderer draws. */
export function splitOpenChatMentionMarks(value: string): MarkdownNode[] {
  const nodes: MarkdownNode[] = []
  let last = 0
  for (const match of value.matchAll(CHIP_MARK)) {
    if (match.index > last) {
      nodes.push({ type: 'text', value: value.slice(last, match.index) })
    }
    nodes.push(chipNode(match[1]))
    last = match.index + match[0].length
  }
  if (last < value.length) {
    nodes.push({ type: 'text', value: value.slice(last) })
  }
  return nodes
}

function visit(node: MarkdownNode): void {
  if (SKIPPED.has(node.type) || !node.children) {
    return
  }
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text' && child.value?.includes('\uE000') && !child.data) {
      return splitOpenChatMentionMarks(child.value)
    }
    // A mark in inline code (a pill typed inside backticks) reads as the `@name` it was.
    if (child.type === 'inlineCode' && child.value?.includes('\uE000')) {
      child.value = child.value.replace(
        CHIP_MARK,
        (_, mark: string) => `@${readOpenChatMentionMark(mark)?.mention.label ?? ''}`
      )
    }
    visit(child)
    return [child]
  })
}

export function remarkOpenChatMentions() {
  return (tree: MarkdownNode): void => {
    visit(tree)
  }
}

type SpanProps = ComponentPropsWithoutRef<'span'> & ExtraProps

/** The extension with open-chat mention marks drawn as chips; other spans draw as before. */
export function withOverhedgeOpenChatMentions(
  extension: CommentMarkdownExtension
): CommentMarkdownExtension {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: every native chat span override (upstream's mention span) is a component taking span props
  const Previous = extension.components.span as ComponentType<SpanProps> | undefined
  function OpenChatMentionSpan(props: SpanProps & { 'data-orca-open-chat'?: string }) {
    const { 'data-orca-open-chat': mark, node, ...rest } = props
    if (mark !== undefined) {
      return <OpenChatMentionChip mark={mark} />
    }
    return Previous ? <Previous node={node} {...rest} /> : <span {...rest} />
  }
  return {
    ...extension,
    remarkPlugins: [...extension.remarkPlugins, remarkOpenChatMentions],
    sanitizeAttributes: {
      ...extension.sanitizeAttributes,
      span: [...(extension.sanitizeAttributes.span ?? []), PROPERTY]
    },
    components: { ...extension.components, span: OpenChatMentionSpan }
  }
}
