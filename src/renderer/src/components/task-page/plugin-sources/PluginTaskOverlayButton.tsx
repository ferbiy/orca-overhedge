// Overhedge: a closed picker of a plugin task; see docs/reference/plugin-authoring.md "Editing a task".
import type React from 'react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'

/** Mounts its overlay on the first press: closed Radix roots doubled the detail's first render. */
export function PluginTaskOverlayButton({
  variant,
  popup,
  label,
  children
}: {
  variant: React.ComponentProps<typeof Button>['variant']
  popup: 'dialog' | 'menu'
  label: React.ReactNode
  /** The overlay around its trigger, open from its first render. */
  children: (trigger: React.JSX.Element) => React.JSX.Element
}): React.JSX.Element {
  const [used, setUsed] = useState(false)
  if (used) {
    return children(
      <Button variant={variant} size="xs">
        {label}
      </Button>
    )
  }
  return (
    <Button
      variant={variant}
      size="xs"
      aria-haspopup={popup}
      aria-expanded={false}
      onClick={() => setUsed(true)}
      onKeyDown={(event) => {
        if (popup === 'menu' && event.key === 'ArrowDown') {
          event.preventDefault()
          setUsed(true)
        }
      }}
    >
      {label}
    </Button>
  )
}
