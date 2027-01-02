// Overhedge: "Open in editor" for a `/memory` file: Orca's own editor, on the chat's host, through
// the same opener chat file links use; a file that can't open says so instead of failing silently.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { openDetectedFilePath } from '@/components/terminal-pane/links/files/terminal-file-open-routing'

export function openClaudeMemoryFile(
  path: string,
  where: { worktreeId: string; worktreePath: string; runtimeEnvironmentId: string | null }
): void {
  openDetectedFilePath(path, null, null, {
    worktreeId: where.worktreeId,
    worktreePath: where.worktreePath,
    runtimeEnvironmentId: where.runtimeEnvironmentId,
    explicitDestination: 'editor',
    onOpenFailure: (failure) => {
      toast.error(
        failure.verdict === 'missing'
          ? translate('overhedge.claudePanels.memory.openMissing', 'That file is no longer there.')
          : translate(
              'overhedge.claudePanels.memory.openFailed',
              "Orca can't open {{value0}} from here.",
              { value0: path }
            )
      )
    }
  })
}
