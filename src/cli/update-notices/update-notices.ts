import { mkdir } from 'node:fs/promises'
import { updateNoticesFolder } from '../../shared/update-notices/update-notice-folder'
import type { CommandHandler } from '../dispatch/dispatch'
import { rejectRemoteSelectionFlags } from '../dispatch/remote-selection-flag-rejection'

export const UPDATE_NOTICE_HANDLERS: Record<string, CommandHandler> = {
  'update-notices path': async (ctx) => {
    rejectRemoteSelectionFlags(
      ctx.flags,
      '`orca update-notices path`. Run it on the host the tool is installed on.'
    )
    const path = updateNoticesFolder(ctx.client.userDataPath)
    await mkdir(path, { recursive: true, mode: 0o700 })
    console.log(ctx.json ? JSON.stringify({ ok: true, result: { path } }, null, 2) : path)
  }
}
