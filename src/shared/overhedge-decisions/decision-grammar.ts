// Overhedge: the `> [!DECISION]` block an agent writes where it needs the person to decide.
//
// Grammar (one block per decision; anything else stays an ordinary quote):
//
//   > [!DECISION]
//   > Drop the old users_old table now, or keep it 30 days?
//   > - Drop now
//   > - Keep 30 days
//
// - A top-level blockquote whose first line is exactly `[!DECISION]` (any case, nothing else on it).
// - Then the question: one or more lines/paragraphs, not empty.
// - Then, optionally, one list (`-`, `*`, `+` or `1.`) as the block's last part: the suggested
//   answers, one short line each, at most MAX_DECISION_OPTIONS. Zero options is allowed.
// - A nested list, a second list, anything after the list, or an empty question: not a decision.
//
// Decisions are numbered 1, 2, ... in the order they appear in the message; the person answers
// with lines `1. <answer>`.
import type { Blockquote, List, Nodes, Paragraph, PhrasingContent, Root, RootContent } from 'mdast'
import { unified } from 'unified'
import remarkParse from 'remark-parse'

export const MAX_DECISION_OPTIONS = 8

/** hast properties the plugin sets (and sanitize must let through). */
export const DECISION_LINE_PROPERTY = 'dataOrcaDecision'
export const DECISION_OPTIONS_PROPERTY = 'dataOrcaDecisionOptions'
export const DECISION_LIST_PROPERTY = 'dataOrcaDecisionList'

const MARKER = /^\[!decision\][ \t]*(?:\r?\n|$)/i

export type ParsedDecision = {
  /** 1-based, in message order. */
  number: number
  /** 1-based source line of the block's first line. */
  line: number
  /** The question as plain text (one line, whitespace collapsed). */
  question: string
  options: string[]
}

function plainText(node: Nodes): string {
  if (node.type === 'break') {
    return ' '
  }
  if ('value' in node && typeof node.value === 'string') {
    return node.value
  }
  return 'children' in node ? (node.children as Nodes[]).map(plainText).join('') : ''
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** The phrasing children after the marker, or null when the paragraph doesn't start with it. */
function afterMarker(paragraph: Paragraph): PhrasingContent[] | null {
  const [first, ...rest] = paragraph.children
  if (first?.type !== 'text') {
    return null
  }
  const match = MARKER.exec(first.value)
  if (!match) {
    return null
  }
  const remainder = first.value.slice(match[0].length)
  if (remainder) {
    return [{ ...first, value: remainder }, ...rest]
  }
  // `[!DECISION]` alone on its line: remark-breaks turned the newline into a break node.
  if (rest.length === 0) {
    return []
  }
  if (match[0].endsWith('\n')) {
    return rest
  }
  return rest[0]?.type === 'break' ? rest.slice(1) : null
}

function optionText(item: List['children'][number]): string | null {
  if (item.children.length !== 1 || item.children[0]?.type !== 'paragraph') {
    return null
  }
  const text = oneLine(plainText(item.children[0]))
  return text ? text : null
}

export type DecisionBlockReading = {
  /** The blockquote's children with the marker taken out and the options list last, if any. */
  children: Blockquote['children']
  question: string
  options: string[]
  list: List | null
}

/** Reads a blockquote as a decision without changing it; null when it isn't one. */
export function readDecisionBlock(quote: Blockquote): DecisionBlockReading | null {
  const [head, ...others] = quote.children
  if (head?.type !== 'paragraph') {
    return null
  }
  const lead = afterMarker(head)
  if (lead === null) {
    return null
  }
  const leadParagraph: Paragraph | null =
    lead.length > 0 && oneLine(lead.map(plainText).join('')) ? { ...head, children: lead } : null
  const last = others.at(-1)
  const list = last?.type === 'list' ? last : null
  const questionParts = list ? others.slice(0, -1) : others
  if (questionParts.some((part) => part.type !== 'paragraph')) {
    return null
  }
  const question = oneLine(
    [leadParagraph, ...questionParts]
      .filter((part) => part !== null)
      .map(plainText)
      .join(' ')
  )
  if (!question) {
    return null
  }
  const options: string[] = []
  for (const item of list?.children ?? []) {
    const text = optionText(item)
    if (text === null) {
      return null
    }
    options.push(text)
  }
  if (options.length > MAX_DECISION_OPTIONS) {
    return null
  }
  return {
    children: [
      ...(leadParagraph ? [leadParagraph] : []),
      ...questionParts,
      ...(list ? [list] : [])
    ],
    question,
    options,
    list
  }
}

function isDecisionQuote(node: RootContent): node is Blockquote {
  return node.type === 'blockquote'
}

/** Remark plugin: marks each top-level decision block for the card renderer. The block keeps its
 *  question and options as children, so a surface without the card still draws a readable quote. */
export function remarkOverhedgeDecisions(): (tree: Root) => void {
  return (tree) => {
    for (const node of tree.children) {
      if (!isDecisionQuote(node)) {
        continue
      }
      const reading = readDecisionBlock(node)
      if (!reading) {
        continue
      }
      node.children = reading.children
      node.data = {
        ...node.data,
        hProperties: {
          ...node.data?.hProperties,
          [DECISION_LINE_PROPERTY]: String(node.position?.start.line ?? 0),
          [DECISION_OPTIONS_PROPERTY]: JSON.stringify(reading.options)
        }
      }
      if (reading.list) {
        reading.list.data = {
          ...reading.list.data,
          hProperties: { ...reading.list.data?.hProperties, [DECISION_LIST_PROPERTY]: 'true' }
        }
      }
    }
  }
}

const parser = unified().use(remarkParse)

/** Every decision in a message, numbered in order. */
export function parseDecisions(markdown: string): ParsedDecision[] {
  if (!/\[!decision\]/i.test(markdown)) {
    return []
  }
  const tree = parser.parse(markdown)
  const decisions: ParsedDecision[] = []
  for (const node of tree.children) {
    const reading = isDecisionQuote(node) ? readDecisionBlock(node) : null
    if (reading) {
      decisions.push({
        number: decisions.length + 1,
        line: node.position?.start.line ?? 0,
        question: reading.question,
        options: reading.options
      })
    }
  }
  return decisions
}

/** Reads the options a card received through its hast property. */
export function readDecisionOptions(value: unknown): string[] {
  if (typeof value !== 'string') {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
}
