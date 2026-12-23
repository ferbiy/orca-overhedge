import { toast } from 'sonner'
import { canShowRightSidebarForView } from '@/components/right-sidebar/visibility/right-sidebar-visibility'
import { deliverLinkToPluginPanel } from '@/components/plugins/frames/plugin-panel-link-delivery'
import { translate } from '@/i18n/i18n'
import { beginLinkOpenRequest } from '@/lib/links/link-open-request'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { isTabWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { useAppStore } from '@/store/index'
import {
  installedPluginDisplayNames,
  isLivePlugin,
  keyedPluginContribution,
  usePluginPanelsStore
} from '@/store/plugins/catalog/plugin-contribution-catalog'
import { withTimeout } from '../../../../../shared/concurrency/promise-timeout-fallback'
import {
  isPluginLinkOpenedReply,
  matchablePluginLinkUrl,
  PLUGIN_LINK_HANDLER_TIMEOUT_MS,
  pluginLinkHandlerCommandId,
  pluginLinkPatternsMatch,
  type PluginLinkHandlerArgs,
  type PluginOpenedLink
} from '../../../../../shared/plugins/contributions/plugin-link-handler-match'
import type { PluginHostLinkHandler } from '../../../../../shared/plugins/plugin-list-entry'
import { pluginWorkspaceId } from '../../../../../shared/plugins/workers/plugin-workspace-id'
import type { HttpLinkAction, HttpLinkActions } from './http-link-destinations'

/** Extra wait for main's answer, which rejects at the deadline itself. */
const UNANSWERED_GRACE_MS = 1_000

type LinkHandler = PluginHostLinkHandler & {
  pluginKey: string
  pluginName: string
  iconUrl?: string
}

export type PluginLinkClick = {
  url: string
  worktreeId: string
  /** Opens the link where a direct click would without plugins. */
  openInBrowser: () => void | Promise<void>
  /** The plugin's panel is showing, so a dialog over it can close. */
  onPanelRevealed?: () => void
}

function handlersFor(url: string): LinkHandler[] {
  const { plugins } = usePluginPanelsStore.getState()
  // Why not in a tab window: it has no right sidebar, so an opened panel would show nothing.
  if (!plugins.some((plugin) => plugin.linkHandlers?.length) || isTabWindow()) {
    return []
  }
  const parsed = matchablePluginLinkUrl(url)
  if (!parsed) {
    return []
  }
  const names = installedPluginDisplayNames(plugins)
  return plugins
    .filter(isLivePlugin)
    .flatMap((plugin) =>
      (plugin.linkHandlers ?? [])
        .filter((handler) => pluginLinkPatternsMatch(handler.match, parsed))
        .map((handler) => keyedPluginContribution(plugin, handler, names))
    )
}

/** The one plugin that takes a Cmd/Ctrl+click; with several candidates the person picks instead. */
function defaultHandler(handlers: readonly LinkHandler[]): LinkHandler | null {
  const [only, ...others] = handlers
  return only?.opensByDefault && others.length === 0 ? only : null
}

/** Sends a direct click to the plugin that opens this link by default; false when none does. */
export function openLinkInDefaultPlugin(click: PluginLinkClick): boolean {
  const handler = defaultHandler(handlersFor(click.url))
  if (!handler) {
    return false
  }
  void openLinkInPlugin(handler, click, 'browser')
  return true
}

/** Adds a row per plugin that opens this link. The default one takes the direct click's row, and
 *  the browser it displaces keeps a row; Shift+click keeps its destination. */
export function withPluginLinkActions(
  actions: HttpLinkActions,
  click: PluginLinkClick
): HttpLinkActions {
  const handlers = handlersFor(click.url)
  if (handlers.length === 0) {
    return actions
  }
  const row = (handler: LinkHandler): HttpLinkAction => {
    const shared = handlers.some((other) => other !== handler && other.title === handler.title)
    return {
      label: shared ? `${handler.title} (${handler.pluginName})` : handler.title,
      plugin: { iconUrl: handler.iconUrl },
      run: () => openLinkInPlugin(handler, click, 'none'),
      runDirect: () => openLinkInPlugin(handler, click, 'browser')
    }
  }
  const primary = defaultHandler(handlers)
  if (!primary) {
    return {
      ...actions,
      secondaryActions: [...(actions.secondaryActions ?? []), ...handlers.map(row)]
    }
  }
  return {
    primary: row(primary),
    alternate: actions.alternate ?? actions.primary,
    secondaryActions: [
      ...(actions.alternate ? [actions.primary] : []),
      ...(actions.secondaryActions ?? [])
    ]
  }
}

async function openLinkInPlugin(
  handler: LinkHandler,
  click: PluginLinkClick,
  fallback: 'browser' | 'none'
): Promise<void> {
  const isCurrentRequest = beginLinkOpenRequest()
  const args: PluginLinkHandlerArgs = {
    url: matchablePluginLinkUrl(click.url)?.href ?? click.url,
    workspaceId: listedWorkspaceId(click.worktreeId)
  }
  const reply = await withTimeout(
    window.api.plugins
      .invokeCommand({
        pluginKey: handler.pluginKey,
        commandId: pluginLinkHandlerCommandId(handler.id),
        args,
        timeoutMs: PLUGIN_LINK_HANDLER_TIMEOUT_MS
      })
      .catch((error: unknown) => {
        console.warn(`[plugins] ${handler.pluginKey} could not open a link:`, error)
        return null
      }),
    PLUGIN_LINK_HANDLER_TIMEOUT_MS + UNANSWERED_GRACE_MS,
    null
  )
  if (isPluginLinkOpenedReply(reply)) {
    // Why: a link clicked since then decides what shows.
    if (handler.panelTabKey && isCurrentRequest()) {
      revealPanel(handler.panelTabKey, click, { ...args, handlerId: handler.id })
    }
    return
  }
  if (fallback === 'none') {
    toast.error(
      translate('overhedge.linkHandlers.failed', '{{value0}} couldn’t open this link', {
        value0: handler.pluginName
      })
    )
    return
  }
  toast.error(
    translate(
      'overhedge.linkHandlers.failedOpenedInBrowser',
      '{{value0}} couldn’t open this link, so it opened in your browser',
      { value0: handler.pluginName }
    )
  )
  await click.openInBrowser()
}

function listedWorkspaceId(worktreeId: string): string | null {
  const worktree = useAppStore.getState().getKnownWorktreeById(worktreeId)
  return worktree
    ? pluginWorkspaceId({ id: worktree.id, identityKey: worktree.identity?.key })
    : null
}

function showsRightSidebar(): boolean {
  const { activeView, activeWorktreeId } = useAppStore.getState()
  return canShowRightSidebarForView(activeView) && Boolean(activeWorktreeId)
}

function revealPanel(
  tabKey: `plugin:${string}`,
  click: PluginLinkClick,
  link: PluginOpenedLink
): void {
  // Why only then: the panel is not tied to a workspace, so a shown one stays put.
  if (!showsRightSidebar()) {
    activateAndRevealWorkspace(click.worktreeId)
  }
  if (!showsRightSidebar()) {
    return
  }
  const state = useAppStore.getState()
  state.setRightSidebarTab(tabKey)
  state.setRightSidebarOpen(true)
  deliverLinkToPluginPanel(tabKey, link)
  click.onPanelRevealed?.()
}
