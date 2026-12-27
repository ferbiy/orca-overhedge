// Overhedge: who `orca chat send` sends as. Inside an Orca chat or terminal it is that chat or
// terminal, as for `orca orchestration send`. Outside any (a script such as the server's deploy.sh,
// cron, a plain ssh shell) upstream's caller lookup guesses a terminal from the working directory and
// fails with no_active_sender_terminal, so deploy.sh's restart notices never went (build 60). There
// it sends with no sender, never as a guessed terminal: only a status message, since nobody could
// get the answer to a question or take a handoff.
import { RuntimeClientError } from '../runtime/connection/types'
import { readInjectedAgentSessionId } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { hasStructuredSessionMarker } from '../../shared/agent-launch/environment/structured-session-marker'

export type ChatSenderDeps = {
  env: NodeJS.ProcessEnv
  /** Upstream's caller lookup (resolveOrchestrationTerminalHandle with `from`). */
  resolve: () => Promise<string | undefined>
}

/** Whether this process runs as an Orca chat or terminal, or names one with --from. */
export function hasOrcaSender(
  flags: ReadonlyMap<string, string | boolean>,
  env: NodeJS.ProcessEnv
): boolean {
  return (
    flags.has('from') ||
    Boolean(readInjectedAgentSessionId(env)) ||
    Boolean(env.ORCA_TERMINAL_HANDLE?.trim()) ||
    Boolean(env.ORCA_AGENT_LAUNCH_TOKEN?.trim()) ||
    hasStructuredSessionMarker(env)
  )
}

/** The `from` of the send: the caller's own, or none outside Orca (a status message only). */
export async function resolveChatSender(
  flags: ReadonlyMap<string, string | boolean>,
  type: string,
  deps: ChatSenderDeps
): Promise<string | undefined> {
  if (hasOrcaSender(flags, deps.env)) {
    return await deps.resolve()
  }
  if (type !== 'status') {
    throw new RuntimeClientError(
      'invalid_argument',
      `Run outside an Orca chat or terminal, this message has no sender to answer, so only --type status can go (not ${type}). Nothing was sent.`
    )
  }
  return undefined
}
