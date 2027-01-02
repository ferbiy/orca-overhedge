// Overhedge: Cmd+J "Team orchestrators…", which opens the Team panel. See OVERHEDGE.md, "Team
// orchestrators".
import { Users } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { CmdJQuickAction } from '../../cmd-j/quick-actions'
import { openOverhedgeTeamPanel } from './team-panel-open'

export function getTeamQuickAction(): CmdJQuickAction {
  const title = translate('overhedge.team.menuItem', 'Team orchestrators…')
  return {
    id: 'overhedge-team-orchestrators',
    kind: 'action',
    title,
    description: translate(
      'overhedge.team.quickActionDescription',
      "See where the team's project orchestrators stand and message them"
    ),
    icon: Users,
    verbKeywords: [
      title,
      translate('overhedge.team.verbs.team', 'team'),
      translate('overhedge.team.verbs.cover', 'cover for teammate')
    ],
    isAvailable: () => ({ available: true }),
    run: async () => {
      openOverhedgeTeamPanel()
      return { status: 'ok' }
    }
  }
}
