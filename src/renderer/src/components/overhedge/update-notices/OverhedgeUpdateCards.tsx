// Overhedge: every update card of this window: its own build's, then other tools', host by host.
import { updateCardShown, useUpdateCards } from '@/lib/update-notices/update-notice-cards'
import { OverhedgeSelfUpdateCardHost } from '../self-update/OverhedgeSelfUpdateCardHost'
import { ToolUpdateCardHost } from './ToolUpdateCardHost'
import { toolCardKey, useUpdateNoticeHosts } from './use-update-notice-hosts'

export function OverhedgeUpdateCards({ autoOpen }: { autoOpen: boolean }): React.JSX.Element {
  const hosts = useUpdateNoticeHosts()
  const cards = useUpdateCards()
  return (
    <>
      {autoOpen ? <OverhedgeSelfUpdateCardHost /> : null}
      {hosts.flatMap((host) =>
        host.state.tools.flatMap((tool) => {
          const key = toolCardKey(host.key, tool.id)
          return updateCardShown(key, tool, cards, autoOpen)
            ? [<ToolUpdateCardHost key={key} cardKey={key} host={host} tool={tool} />]
            : []
        })
      )}
    </>
  )
}
