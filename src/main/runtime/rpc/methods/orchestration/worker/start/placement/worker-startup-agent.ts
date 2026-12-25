import type { AgentLaunchPreferences } from '../../../../../../../../shared/agent-session/lifecycle/operations/agent-session-host-authority'

export type LaunchPreferences = AgentLaunchPreferences

/** What a new worktree's startup agent launches with, as worktree creation names it. */
export function startupAgentFields(choices: {
  launchPreferences?: LaunchPreferences
  startupPrompt?: string
  onStartupPromptCarry?: (carried: boolean) => void
  /** Overhedge: a reserved `tabId:leafId`, pinned to a Claude account before the agent spawns. */
  startupPaneKey?: string
}): {
  startupLaunchPreferences?: LaunchPreferences
  startupPrompt?: string
  onStartupPromptCarry?: (carried: boolean) => void
  startupPaneKey?: string
} {
  const { launchPreferences, startupPrompt, onStartupPromptCarry, startupPaneKey } = choices
  return {
    ...(startupPrompt ? { startupPrompt } : {}),
    ...(onStartupPromptCarry ? { onStartupPromptCarry } : {}),
    ...(launchPreferences ? { startupLaunchPreferences: launchPreferences } : {}),
    ...(startupPaneKey ? { startupPaneKey } : {})
  }
}
