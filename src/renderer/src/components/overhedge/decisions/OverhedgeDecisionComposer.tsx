// Overhedge: a structured chat's composer with the "Needs your decision" bar above it (the session's
// one-word slot: it renders this in place of NativeChatComposer). The bar reads the chat's messages
// from the composer's recall source and the turn state from its Stop controls.
import { forwardRef } from 'react'
import { NativeChatComposer } from '../../native-chat/composer/NativeChatComposer'
import type {
  NativeChatComposerHandle,
  NativeChatComposerProps
} from '../../native-chat/composer/native-chat-composer-types'
import { OverhedgeDecisionBar } from './OverhedgeDecisionBar'

const NO_MESSAGES: never[] = []

export const OverhedgeDecisionComposer = forwardRef<
  NativeChatComposerHandle,
  NativeChatComposerProps
>(function OverhedgeDecisionComposer(props, ref) {
  return (
    <>
      {props.draftScopeKey ? (
        <OverhedgeDecisionBar
          draftScopeKey={props.draftScopeKey}
          messages={props.recallSource?.messages ?? NO_MESSAGES}
          working={props.isWorking === true}
        />
      ) : null}
      <NativeChatComposer ref={ref} {...props} />
    </>
  )
})
