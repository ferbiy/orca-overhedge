import type { PluginOpenedLink } from '../../../../../shared/plugins/contributions/plugin-link-handler-match'

/** A panel that never loads must not open an old link when it is shown much later. */
const UNDELIVERED_LINK_TTL_MS = 30_000

type Receiver = (link: PluginOpenedLink) => void

const receivers = new Map<string, Receiver>()
const waiting = new Map<string, { link: PluginOpenedLink; expiresAt: number }>()

/** Hands a link to this window's panel now, or once its frame is ready; the newest link wins. */
export function deliverLinkToPluginPanel(tabKey: string, link: PluginOpenedLink): void {
  waiting.delete(tabKey)
  const receive = receivers.get(tabKey)
  if (receive) {
    receive(link)
    return
  }
  waiting.set(tabKey, { link, expiresAt: Date.now() + UNDELIVERED_LINK_TTL_MS })
}

/** The panel's frame is loaded and shown; returns the function that stops delivery to it. */
export function receivePluginPanelLinks(tabKey: string, receive: Receiver): () => void {
  receivers.set(tabKey, receive)
  const held = waiting.get(tabKey)
  waiting.delete(tabKey)
  if (held && Date.now() < held.expiresAt) {
    receive(held.link)
  }
  return () => {
    if (receivers.get(tabKey) === receive) {
      receivers.delete(tabKey)
    }
  }
}
