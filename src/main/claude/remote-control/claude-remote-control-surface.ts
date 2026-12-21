// overhedge: upstream's Claude control surface plus `remoteControl`. Built here, not inside
// `createClaudeControlSurface`, because that upstream file is at its 300-line cap since 1.4.309.
import {
  CLAUDE_DEFAULT_REQUEST_TIMEOUT_MS,
  createClaudeControlSurface,
  runClaudeControl,
  type ClaudeControlQuery,
  type ClaudeControlSurface
} from '../sdk-transport/claude-agent-sdk-control-requests'
import {
  claudeRemoteControlControls,
  type ClaudeRemoteControlSurface
} from './claude-remote-control'

export type OverhedgeClaudeControlSurface = ClaudeControlSurface & ClaudeRemoteControlSurface

/** `run` is the same deadline wrapper upstream's surface uses for its own requests. */
export function createOverhedgeClaudeControlSurface(
  query: ClaudeControlQuery
): OverhedgeClaudeControlSurface {
  const run = <T>(
    subtype: string,
    invoke: (query: ClaudeControlQuery) => Promise<T>,
    timeoutMs: number | null = CLAUDE_DEFAULT_REQUEST_TIMEOUT_MS
  ): Promise<T> => {
    const timedQuery = timeoutMs === null ? undefined : query.withControlRequestTimeout?.(timeoutMs)
    return runClaudeControl(
      subtype,
      () => invoke(timedQuery ?? query),
      timedQuery ? null : timeoutMs
    )
  }
  return { ...createClaudeControlSurface(query), ...claudeRemoteControlControls(query, run) }
}
