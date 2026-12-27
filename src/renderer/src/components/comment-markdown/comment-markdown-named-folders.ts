import type { Processor } from 'unified'
import type { NativeChatNamedFolders } from '../../../../shared/native-chat/file-access/native-chat-named-folders'

declare module 'unified' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- module augmentation
  interface Data {
    nativeChatNamedFolders?: NativeChatNamedFolders
  }
}

/** The folders named outside a block, as a string so an unchanged block keeps its memo; undefined
 *  when the content names none. */
export function namedFoldersAroundBlock(
  folders: readonly { path: string; index: number }[],
  start: number,
  end: number
): string | undefined {
  if (folders.length === 0) {
    return undefined
  }
  const around: NativeChatNamedFolders = {
    before: folders.filter(({ index }) => index < start).map(({ path }) => path),
    after: folders.filter(({ index }) => index >= end).map(({ path }) => path)
  }
  return JSON.stringify(around)
}

/** Hands `namedFoldersAroundBlock` to the file-link plugin; must come before it. */
export function remarkNamedFolders(this: Processor, around: string): void {
  this.data('nativeChatNamedFolders', JSON.parse(around))
}
