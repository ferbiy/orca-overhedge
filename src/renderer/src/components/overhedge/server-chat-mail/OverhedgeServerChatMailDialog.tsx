// Overhedge: "Chats on paired servers", where a person lets each paired server's chats message the
// chats on this computer (server → Mac chat delivery). Opened from Cmd+J. See OVERHEDGE.md,
// "Server → Mac chat delivery".
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Server } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import type { ServerChatMailList } from '../../../../../shared/chat-routing/server-chat-mail-contract'
import {
  closeServerChatMailDialog,
  readServerChatMail,
  setServerChatMail,
  useServerChatMailOpen
} from './server-chat-mail-client'

type Load =
  | { kind: 'loading' }
  | { kind: 'unsupported' }
  | { kind: 'ready'; list: ServerChatMailList }

/** Mount once; opens on `openServerChatMailDialog()`. */
export function OverhedgeServerChatMailDialogHost(): React.JSX.Element | null {
  const open = useServerChatMailOpen()
  return open === null ? null : <OverhedgeServerChatMailDialog key={open} />
}

function OverhedgeServerChatMailDialog(): React.JSX.Element {
  const t = useTranslate()
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void readServerChatMail().then((list) => {
      if (live) {
        setLoad(list ? { kind: 'ready', list } : { kind: 'unsupported' })
      }
    })
    return () => {
      live = false
    }
  }, [])

  const toggle = async (environmentId: string, name: string, allowed: boolean): Promise<void> => {
    setBusy(environmentId)
    try {
      await setServerChatMail(environmentId, allowed)
      setLoad((current) =>
        current.kind === 'ready'
          ? {
              kind: 'ready',
              list: {
                ...current.list,
                servers: current.list.servers.map((server) =>
                  server.environmentId === environmentId ? { ...server, allowed } : server
                )
              }
            }
          : current
      )
      toast.success(
        allowed
          ? t(
              'overhedge.serverChatMail.allowed',
              'Chats on {{server}} can now message chats here',
              {
                server: name
              }
            )
          : t(
              'overhedge.serverChatMail.stopped',
              'Chats on {{server}} can no longer message chats here',
              {
                server: name
              }
            )
      )
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t('overhedge.serverChatMail.failed', 'Orca did not change it.')
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && closeServerChatMailDialog()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t('overhedge.serverChatMail.title', 'Chats on paired servers')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'overhedge.serverChatMail.description',
              "An allowed server's chats see the open chats on this computer and can send them messages. While this computer is off, a message waits on the server for up to 24 hours."
            )}
          </DialogDescription>
        </DialogHeader>
        {load.kind === 'loading' ? (
          <p className="text-sm text-muted-foreground">
            {t('overhedge.serverChatMail.loading', 'Reading paired servers…')}
          </p>
        ) : load.kind === 'unsupported' ? (
          <p className="text-sm text-muted-foreground">
            {t('overhedge.serverChatMail.unsupported', 'This Orca cannot do this yet.')}
          </p>
        ) : load.list.servers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('overhedge.serverChatMail.none', 'No Orca server is paired with this computer.')}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {load.list.servers.map((server) => (
              <li key={server.environmentId} className="flex items-center gap-3 px-3 py-2">
                <Server className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{server.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {server.allowed
                      ? t('overhedge.serverChatMail.on', 'Its chats can message chats here')
                      : t('overhedge.serverChatMail.off', 'Its chats cannot message chats here')}
                  </div>
                </div>
                <Switch
                  checked={server.allowed}
                  disabled={!load.list.canChange || busy !== null}
                  aria-label={t(
                    'overhedge.serverChatMail.toggle',
                    'Let chats on {{server}} message chats here',
                    {
                      server: server.name
                    }
                  )}
                  onCheckedChange={(checked) =>
                    void toggle(server.environmentId, server.name, checked)
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
