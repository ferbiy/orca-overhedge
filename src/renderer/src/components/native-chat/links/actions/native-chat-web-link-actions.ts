import type { LinkActionRequest } from '@/components/link-actions/link-action-request'
// Chat shares the terminal's link-click vocabulary: plain click asks, modifier click opens.
import {
  isTerminalLinkActionActivation,
  isTerminalLinkDirectActivation
} from '@/components/terminal-pane/links/gestures/terminal-link-activation'
import type { TerminalLinkClickBehavior } from '@/components/terminal-pane/links/gestures/terminal-link-click-behavior'
import {
  buildHttpLinkActions,
  httpLinkDirectClickDestination,
  openRoutedHttpLink,
  type HttpLinkActionDestinations,
  type HttpLinkDestination
} from '@/lib/browser/navigation/http-link-destinations'
import {
  openLinkInDefaultPlugin,
  withPluginLinkActions
} from '@/lib/browser/navigation/plugin-link-handlers'
import type { HttpLinkSourceOwner } from '@/lib/browser/navigation/http-link-routing'
import { beginLinkOpenRequest } from '@/lib/links/link-open-request'
import type { NativeChatFileLinkContext } from './native-chat-file-link-context'

export type NativeChatWebLinkDeps = {
  worktreeId: string
  sourceTabId?: string | null
  sourceOwner: HttpLinkSourceOwner
  openWebInOwnerWindow?: NativeChatFileLinkContext['openWebInOwnerWindow']
  destinations: HttpLinkActionDestinations
  /** Off: a plain click opens the routed destination outright, as it did before actions existed. */
  actionsEnabled: boolean
  plainClickBehavior?: TerminalLinkClickBehavior
  /** Offer plugins that open this link; off on surfaces that are not chat. */
  pluginLinks?: boolean
  restoreFocus: () => void
  request: (request: LinkActionRequest) => void
}

type ChatLinkMouseEvent = Pick<
  MouseEvent,
  'altKey' | 'clientX' | 'clientY' | 'ctrlKey' | 'metaKey' | 'shiftKey'
> & {
  detail?: number
  currentTarget?: Pick<HTMLElement, 'getBoundingClientRect'>
  button?: number
  preventDefault: () => void
}

export function openNativeChatWebLink(
  url: string,
  deps: Pick<
    NativeChatWebLinkDeps,
    'worktreeId' | 'sourceOwner' | 'sourceTabId' | 'openWebInOwnerWindow'
  >,
  destination: HttpLinkDestination | undefined,
  openInSourceGroup = false
): void {
  if (destination === 'orca' && !openInSourceGroup && deps.openWebInOwnerWindow?.(url)) {
    beginLinkOpenRequest()
    return
  }
  openRoutedHttpLink(url, {
    worktreeId: deps.worktreeId,
    ...(deps.sourceTabId ? { sourceTabId: deps.sourceTabId } : {}),
    ...(openInSourceGroup ? { openInSourceGroup: true } : {}),
    sourceOwner: deps.sourceOwner,
    modifierHeld: false,
    ...(destination ? { forceDestination: destination } : {})
  })
}

/** Returns true when the click was consumed; false leaves the anchor's default. */
export function handleNativeChatWebLink(
  event: ChatLinkMouseEvent,
  url: string,
  deps: NativeChatWebLinkDeps
): boolean {
  const open = (destination: HttpLinkDestination | undefined): void =>
    openNativeChatWebLink(url, deps, destination)
  const click = {
    url,
    worktreeId: deps.worktreeId,
    openInBrowser: () => open(deps.destinations.primary)
  }
  const openDefault = (): void => {
    if (!deps.pluginLinks || !openLinkInDefaultPlugin(click)) {
      open(deps.destinations.primary)
    }
  }

  if (isTerminalLinkDirectActivation(event)) {
    event.preventDefault()
    if (event.shiftKey) {
      open(httpLinkDirectClickDestination(deps.destinations, true))
    } else {
      openDefault()
    }
    return true
  }
  if (!isTerminalLinkActionActivation(event)) {
    return false
  }

  if (!deps.actionsEnabled) {
    if (deps.plainClickBehavior === 'none') {
      return false
    }
    event.preventDefault()
    openDefault()
    return true
  }
  event.preventDefault()
  const actions = buildHttpLinkActions(deps.destinations, open, {
    ...deps,
    url,
    openInSourceGroup: () => openNativeChatWebLink(url, deps, 'orca', true)
  })
  const keyboardAnchor = event.detail === 0 ? event.currentTarget?.getBoundingClientRect() : null
  deps.request({
    anchorX: keyboardAnchor?.left ?? event.clientX,
    anchorY: keyboardAnchor?.bottom ?? event.clientY,
    destination: url,
    kind: 'url',
    restoreFocus: deps.restoreFocus,
    ...(deps.pluginLinks ? withPluginLinkActions(actions, click) : actions)
  })
  return true
}
