// Overhedge: remark plugin that marks each top-level `[!DECISION]` block for the card renderer.
// The block keeps its question and options as children, so a surface without the card still draws
// a readable quote. Runs after remark-breaks; the grammar reads break nodes as line ends.
import type { Root } from 'mdast'
import {
  DECISION_LINE_PROPERTY,
  DECISION_LIST_PROPERTY,
  DECISION_OPTIONS_PROPERTY,
  isDecisionQuote,
  readDecisionBlock
} from '../../../../../shared/overhedge-decisions/decision-grammar'

export function remarkOverhedgeDecisions(): (tree: Root) => void {
  return (tree) => {
    for (const node of tree.children) {
      const reading = isDecisionQuote(node) ? readDecisionBlock(node) : null
      if (!reading || node.type !== 'blockquote') {
        continue
      }
      node.children = reading.children
      node.data = {
        ...node.data,
        hProperties: {
          ...node.data?.hProperties,
          // The block's line within the text this render parsed (one block of a growing reply).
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
