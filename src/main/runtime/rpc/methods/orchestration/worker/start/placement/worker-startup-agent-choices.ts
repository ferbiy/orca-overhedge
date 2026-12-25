import type { AgentLaunchPreferences } from '../../../../../../../../shared/agent-session/lifecycle/operations/agent-session-host-authority'

/** What a new worktree's startup agent launches with. */
export type WorkerStartupAgentChoices = {
  launchPreferences?: AgentLaunchPreferences
  /** Overhedge: a reserved `tabId:leafId`, pinned to a Claude account before the agent spawns. */
  startupPaneKey?: string
}

export function workerStartupAgentFields(choices: WorkerStartupAgentChoices): {
  startupLaunchPreferences?: AgentLaunchPreferences
  startupPaneKey?: string
} {
  return {
    ...(choices.launchPreferences ? { startupLaunchPreferences: choices.launchPreferences } : {}),
    ...(choices.startupPaneKey ? { startupPaneKey: choices.startupPaneKey } : {})
  }
}
