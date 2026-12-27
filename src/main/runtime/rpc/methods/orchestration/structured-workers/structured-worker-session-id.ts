// Overhedge: a structured worker's session id. worker-placement-topology.ts may hand
// createStructuredWorkerSession a reserved one (already pinned to a Claude account, so the
// worker's first launch runs on its pin); otherwise a new one, as upstream makes.
import { randomUUID } from 'node:crypto'

export function structuredWorkerSessionId(args: object): string {
  return 'sessionId' in args && typeof args.sessionId === 'string' && args.sessionId
    ? args.sessionId
    : randomUUID()
}
