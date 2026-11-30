// Overhedge: what the chat header's Remote Control button shows, from `agentSession.remoteControl`'s
// answer. Pure, so it is tested without React. See OVERHEDGE.md, "Remote Control button".
import type { OverhedgeRemoteControlAnswer } from '../../../../../shared/rpc-contract/overhedge-remote-control-params'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'

/** The button's view: the host's answer, or why there is none. */
export type RemoteControlView =
  | { kind: 'loading' }
  /** The host's Orca predates the method (`method_not_found`): the control hides itself. */
  | { kind: 'unsupported' }
  /** The call itself failed (host out of reach, timeout); the state on the host is unknown. */
  | { kind: 'unreachable'; error: string }
  | { kind: 'answer'; answer: OverhedgeRemoteControlAnswer }

export type RemoteControlDot = 'on' | 'starting' | 'error' | 'off'

/** Token colours only, like upstream's status dots. */
export function remoteControlDotClass(dot: RemoteControlDot): string {
  switch (dot) {
    case 'on':
      return 'bg-emerald-500'
    case 'starting':
      return 'bg-amber-500 animate-pulse motion-reduce:animate-none'
    case 'error':
      return 'bg-destructive'
    case 'off':
      return 'bg-muted-foreground'
  }
}

export function remoteControlDot(view: RemoteControlView): RemoteControlDot {
  if (view.kind === 'unreachable') {
    return 'error'
  }
  if (view.kind !== 'answer') {
    return 'off'
  }
  const { answer } = view
  switch (answer.state) {
    case 'on':
      return 'on'
    case 'starting':
      return 'starting'
    case 'error':
      return 'error'
    case 'no-child':
      return answer.wanted ? 'starting' : 'off'
    case 'off':
      return 'off'
  }
}

export type RemoteControlSwitch = {
  checked: boolean
  /** A toggle is running; the switch shows a spinner and takes no input. */
  pending: boolean
  disabled: boolean
}

/** The switch shows where the chat is going: on while turning on, off while turning off. */
export function remoteControlSwitch(view: RemoteControlView, busy: boolean): RemoteControlSwitch {
  if (view.kind !== 'answer') {
    return { checked: false, pending: busy, disabled: true }
  }
  const { answer } = view
  if (answer.state === 'starting') {
    return { checked: answer.pending === 'on', pending: true, disabled: true }
  }
  if (answer.state === 'no-child') {
    // Nothing to toggle until the chat's Claude runs; a wanted one turns back on by itself.
    return { checked: answer.wanted === true, pending: false, disabled: true }
  }
  return { checked: answer.state === 'on', pending: busy, disabled: busy }
}

/** The editable name is used only when turning on; a chat that is on shows the name it runs as. */
export function remoteControlNameEditable(view: RemoteControlView): boolean {
  return view.kind === 'answer' && (view.answer.state === 'off' || view.answer.state === 'error')
}

/** The name the field starts with: the running name, else the chat's title. */
export function remoteControlInitialName(
  view: RemoteControlView,
  chatTitle: string | null | undefined
): string {
  const running = view.kind === 'answer' && 'name' in view.answer ? view.answer.name : undefined
  return running ?? chatTitle?.trim() ?? ''
}

export function remoteControlUrl(view: RemoteControlView): string | null {
  return view.kind === 'answer' && view.answer.state === 'on' ? (view.answer.url ?? null) : null
}

export function remoteControlAccount(view: RemoteControlView): string | null {
  return view.kind === 'answer' ? (view.answer.account ?? null) : null
}

export function remoteControlError(view: RemoteControlView): string | null {
  if (view.kind === 'unreachable') {
    return view.error
  }
  return view.kind === 'answer' && view.answer.state === 'error' ? view.answer.error : null
}

/** Identifies the newest Remote Control status row in a transcript: `/rc`, the button and the
 *  registry (Claude restarted, turned back on) all write or revise one, so a change of this key is
 *  the cue to read the state again. Null when the transcript has none. */
export function latestRemoteControlRowKey(
  items: readonly Pick<AgentJournalRenderItem, 'itemId' | 'revision' | 'body'>[]
): string | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]
    const body = item?.body
    const text = body?.kind === 'status' && 'text' in body ? body.text : undefined
    if (item && typeof text === 'string' && text.includes('Remote Control')) {
      return `${item.itemId}:${item.revision}`
    }
  }
  return null
}

/** True for the refusal of a host whose Orca predates the method. */
export function isMethodNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'method_not_found'
  )
}

/** Which explanation the popover shows under the switch. */
export type RemoteControlPhase =
  | 'loading'
  | 'unreachable'
  | 'off'
  | 'turning-on'
  | 'turning-off'
  | 'on'
  | 'no-child'
  | 'no-child-wanted'
  | 'error'

export function remoteControlPhase(view: RemoteControlView): RemoteControlPhase {
  if (view.kind === 'loading' || view.kind === 'unsupported') {
    return 'loading'
  }
  if (view.kind === 'unreachable') {
    return 'unreachable'
  }
  const { answer } = view
  switch (answer.state) {
    case 'starting':
      return answer.pending === 'off' ? 'turning-off' : 'turning-on'
    case 'no-child':
      return answer.wanted ? 'no-child-wanted' : 'no-child'
    case 'on':
    case 'off':
    case 'error':
      return answer.state
  }
}
