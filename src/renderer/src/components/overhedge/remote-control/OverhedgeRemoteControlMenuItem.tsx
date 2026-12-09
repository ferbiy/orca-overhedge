// Overhedge: "Remote Control" in the chat's `⋯` menu, a keyboard path to the header button's popover.
// Shown only where that button is mounted (a Claude chat on a host that has the method).
import { Smartphone } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { requestRemoteControlPopover, useRemoteControlButtonMounted } from './remote-control-client'

export function OverhedgeRemoteControlMenuItem({
  sessionId
}: {
  sessionId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const available = useRemoteControlButtonMounted(sessionId)
  if (!available) {
    return null
  }
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onSelect={() => {
          // After the menu has closed, so its own focus return does not close the popover.
          window.setTimeout(() => requestRemoteControlPopover(sessionId), 0)
        }}
      >
        <Smartphone />
        {t('overhedge.remoteControl.title', 'Remote Control')}
      </DropdownMenuItem>
    </>
  )
}
