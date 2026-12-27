// Overhedge: spawn-preflight relaunches a pinned Claude terminal on its pin, so an automatic
// switch restart records the pin as the account the pane runs under, not the switch target.
import { getClaudeProfileRouter } from '../profiles/routing/claude-profile-installed-router'
import { pinnedClaudeAccountForTerminal } from './claude-chat-account-pins'

export function claudeRestartLaunchAccount(
  provider: string,
  paneKey: string,
  target: string | null | undefined
): string | null | undefined {
  const router = provider === 'claude' ? getClaudeProfileRouter() : undefined
  return (router && pinnedClaudeAccountForTerminal(router, paneKey)?.accountId) || target
}
