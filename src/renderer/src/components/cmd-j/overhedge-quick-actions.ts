// Overhedge: fork Cmd+J actions, spread once into upstream's list (quick-actions.ts). Each entry
// comes from its own fork module; keep them independent so features merge as one-line additions.
import type { CmdJQuickAction } from './quick-actions'
import { getMoveChatsQuickAction } from '../overhedge/move-chats/move-chats-quick-action'

export function getOverhedgeQuickActions(): CmdJQuickAction[] {
  return [getMoveChatsQuickAction()]
}
