// Overhedge: one external inbox per host process. Runtime construction calls installExternalInbox
// (a one-line slot); it reopens an existing inbox file shortly after start, so input accepted before
// a restart is delivered without waiting for the helper to call again. See OVERHEDGE.md,
// "External inbox".
import { existsSync } from 'node:fs'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { EXTERNAL_INBOX_DB_FILE } from './external-inbox-db'
import {
  createExternalInboxHostPort,
  defaultExternalInboxHostSource
} from './external-inbox-host-port'
import { ExternalInboxService } from './external-inbox-service'

type InboxRuntime = { ensureStructuredAgentSessionHost(): Promise<void> }

let service: ExternalInboxService | null = null
let runtime: InboxRuntime | null = null

function inboxPath(): string | null {
  try {
    return join(getAppEnvironment().getPath('userData'), EXTERNAL_INBOX_DB_FILE)
  } catch {
    return null
  }
}

function log(line: string): void {
  console.warn(line)
}

/** This host's inbox; `create` opens (and makes) the file, otherwise only an existing one. */
export function getExternalInboxService(options: { create: boolean }): ExternalInboxService | null {
  if (service) {
    return service
  }
  const path = inboxPath()
  if (!path || (!options.create && !existsSync(path))) {
    return null
  }
  const ensure = runtime ? () => runtime!.ensureStructuredAgentSessionHost() : undefined
  service = new ExternalInboxService(
    path,
    createExternalInboxHostPort(defaultExternalInboxHostSource(ensure)),
    { log }
  )
  service.start()
  return service
}

/** Tests only: drop the process's inbox. */
export function resetExternalInboxForTests(next: ExternalInboxService | null = null): void {
  service?.close()
  service = next
}

export function installExternalInbox(owner: InboxRuntime): { dispose(): void } {
  runtime = owner
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  // Why async: the reopen timer is armed only when a file exists, so a runtime that never had an
  // inbox leaves no timer behind, and construction makes no synchronous fs call.
  const path = inboxPath()
  if (path) {
    void access(path).then(
      () => {
        if (!disposed) {
          timer = setTimeout(() => {
            try {
              getExternalInboxService({ create: false })
            } catch (error) {
              log(
                `[overhedge:external-inbox] could not reopen the inbox: ${error instanceof Error ? error.name : 'unknown'}`
              )
            }
          }, 1_000)
          timer.unref?.()
        }
      },
      () => {}
    )
  }
  return {
    dispose: () => {
      disposed = true
      if (timer) {
        clearTimeout(timer)
      }
    }
  }
}
