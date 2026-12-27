// Overhedge: adds the `[!DECISION]` card to a native chat markdown extension (document variant).
// The plugin marks decision blockquotes; this blockquote renderer draws the card where the message
// has a decision scope, and upstream's ordinary quote everywhere else.
import { Children, isValidElement, useContext, type ReactNode } from 'react'
import type { ExtraProps } from 'react-markdown'
import type { CommentMarkdownExtension } from '@/components/comment-markdown/CommentMarkdown'
import { createDocumentCommentMarkdownComponents } from '@/components/comment-markdown/comment-markdown-element-renderers'
import { CommentMarkdownBlockLineContext } from '@/components/comment-markdown/comment-markdown-code-renderers'
import {
  DECISION_LINE_PROPERTY,
  DECISION_LIST_PROPERTY,
  DECISION_OPTIONS_PROPERTY,
  readDecisionOptions
} from '../../../../../shared/overhedge-decisions/decision-grammar'
import { decisionId } from '../../../../../shared/overhedge-decisions/decision-session'
import { remarkOverhedgeDecisions } from './remark-overhedge-decisions'
import { useOpenDecisions, useSupersededDecisions } from './decision-session-store'
import { useDecisionMessageScope } from './decision-message-context'
import { OverhedgeDecisionCard } from './OverhedgeDecisionCard'

type BlockquoteProps = React.ComponentPropsWithoutRef<'blockquote'> & ExtraProps

// Capitalised: the React Compiler inlines a local alias, and a lowercase name would draw as a tag.
const UpstreamBlockquote = createDocumentCommentMarkdownComponents(undefined).blockquote

function FallbackQuote(props: BlockquoteProps): React.JSX.Element {
  return typeof UpstreamBlockquote === 'function' ? (
    <UpstreamBlockquote {...props} />
  ) : (
    <blockquote>{props.children}</blockquote>
  )
}

type ElementWithNode = { node?: { properties?: Record<string, unknown> } }

function withoutOptionsList(children: ReactNode): ReactNode[] {
  return Children.toArray(children).filter(
    (child) =>
      !(
        isValidElement<ElementWithNode>(child) &&
        child.props.node?.properties?.[DECISION_LIST_PROPERTY] !== undefined
      )
  )
}

function DecisionBlockquote(props: BlockquoteProps): React.JSX.Element {
  const scope = useDecisionMessageScope()
  const blockLine = useContext(CommentMarkdownBlockLineContext)
  const open = useOpenDecisions(scope?.draftScopeKey ?? null)
  const superseded = useSupersededDecisions(scope?.draftScopeKey ?? null)
  const properties = props.node?.properties
  const line = Number(properties?.[DECISION_LINE_PROPERTY])
  // Lines in the tree count from the rendered block's start.
  const decision =
    scope && Number.isFinite(line) && line > 0
      ? scope.decisions.find((item) => item.line === blockLine + line - 1)
      : undefined
  if (!scope || !decision) {
    return <FallbackQuote {...props} />
  }
  // The message's own order gives the stable id; the chat-wide list gives the shown number.
  const id = decisionId(scope.messageId, decision.number - 1)
  return (
    <OverhedgeDecisionCard
      decisionId={id}
      number={open.find((item) => item.id === id)?.number ?? null}
      askedAgain={superseded.has(id)}
      question={withoutOptionsList(props.children)}
      questionText={decision.question}
      // The drawn block's own options: a reply still arriving may hold fewer than the whole one.
      options={readDecisionOptions(properties?.[DECISION_OPTIONS_PROPERTY])}
      draftScopeKey={scope.draftScopeKey}
    />
  )
}

/** The extension with decision blocks marked and drawn. */
export function withOverhedgeDecisions(
  extension: CommentMarkdownExtension
): CommentMarkdownExtension {
  return {
    ...extension,
    remarkPlugins: [...extension.remarkPlugins, remarkOverhedgeDecisions],
    sanitizeAttributes: {
      ...extension.sanitizeAttributes,
      blockquote: [
        ...(extension.sanitizeAttributes.blockquote ?? []),
        DECISION_LINE_PROPERTY,
        DECISION_OPTIONS_PROPERTY
      ],
      ul: [...(extension.sanitizeAttributes.ul ?? []), DECISION_LIST_PROPERTY],
      ol: [...(extension.sanitizeAttributes.ol ?? []), DECISION_LIST_PROPERTY]
    },
    components: { ...extension.components, blockquote: DecisionBlockquote }
  }
}
