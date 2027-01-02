// Overhedge: one external inbox per host process. Runtime construction calls installExternalInbox
// (a slot in deferred-external-conversations.ts); it reopens an existing inbox file right after start, so input accepted before
// a restart is delivered without waiting for the helper to call again. See OVERHEDGE.md,
// "External inbox".
import { existsSync } from 'node:fs'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '#shared/app-lifecycle/app-environment'
import { EXTERNAL_INBOX_DB_FILE } from './external-inbox-db'
import {
  createExternalInboxHostPort,
  defaultExternalInboxHostSource
} from './external-inbox-host-port'
import { ExternalInboxService } from './external-inbox-service'

type InboxRuntime = {
  parts: { chatHost: { ensureStructuredAgentSessionHost: () => Promise<unknown> } }
}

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
  const owner = runtime
  // Read on use: the runtime hands itself over before its parts exist.
  const ensure = owner
    ? async (): Promise<void> => {
        await owner.parts.chatHost.ensureStructuredAgentSessionHost()
      }
    : undefined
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
  // Reopens an existing inbox once an async check finds its file; no file means nothing to reopen
  // (the helper's first call makes one). No timer, so a runtime built in a test leaves nothing
  // pending.
  let disposed = false
  const path = inboxPath()
  if (path) {
    void access(path).then(
      () => {
        if (disposed) {
          return
        }
        try {
          getExternalInboxService({ create: false })
        } catch (error) {
          log(
            `[overhedge:external-inbox] could not reopen the inbox: ${error instanceof Error ? error.name : 'unknown'}`
          )
        }
      },
      () => {}
    )
  }
  return {
    dispose: () => {
      disposed = true
    }
  }
}
