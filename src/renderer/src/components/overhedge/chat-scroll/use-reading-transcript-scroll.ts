import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { nativeChatFollowsNewMessages } from '../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import type { NativeChatTranscriptSlot } from '../../native-chat/conversation/slots/native-chat-transcript-slots'
import type { NativeChatTranscriptWindow } from '../../native-chat/viewport/virtualization/native-chat-transcript-window-types'
import { nativeChatSlotKey } from '../../native-chat/conversation/slots/native-chat-transcript-slot-selection'
import { rowSize } from '../../native-chat/viewport/new-rows/native-chat-new-rows-marker'
import { useNativeChatTranscriptScroll } from '../../native-chat/viewport/scroll/use-native-chat-transcript-scroll'
import type {
  NativeChatTranscriptScroll,
  NativeChatTranscriptScrollOptions
} from '../../native-chat/viewport/scroll/native-chat-transcript-scroll-types'
import type { ChatReadingHoldRows } from './chat-reading-hold'

function isOwnMessage(slot: NativeChatTranscriptSlot): boolean {
  if (slot.kind !== 'message') {
    return false
  }
  const { role, orcaNotice, from, stoppedBeforeStart, automationRun } = slot.message
  return (
    role === 'user' &&
    orcaNotice === undefined &&
    from === undefined &&
    stoppedBeforeStart !== true &&
    automationRun === undefined
  )
}

/** Undefined while the chat follows every new message. */
function useChatReadingHoldRows(
  slots: readonly NativeChatTranscriptSlot[],
  ready: boolean,
  { rowTop, alignRowToTop }: Pick<NativeChatTranscriptWindow, 'rowTop' | 'alignRowToTop'>
): ChatReadingHoldRows | undefined {
  const follows = useAppStoreKey('settings', nativeChatFollowsNewMessages)
  return useMemo(() => {
    if (follows) {
      return undefined
    }
    const index = slots.findLastIndex(isOwnMessage)
    const slot = slots[index]
    const last = slots.at(-1)
    return {
      ready,
      revision: slots,
      newest: () => (last ? `${nativeChatSlotKey(last)} ${rowSize(last)}` : ''),
      sentKey: slot?.kind === 'message' ? slot.message.id : null,
      sentTop: () => rowTop(index),
      alignSent: () => alignRowToTop(index)
    }
  }, [alignRowToTop, follows, ready, rowTop, slots])
}

/** The transcript's scroll, holding still at the reader's own message unless the chat follows. */
export function useReadingTranscriptScroll(
  [slots, session, window]: [
    readonly NativeChatTranscriptSlot[],
    { readCurrent?: boolean },
    NativeChatTranscriptWindow
  ],
  options: NativeChatTranscriptScrollOptions
): NativeChatTranscriptScroll {
  const readingHold = useChatReadingHoldRows(slots, session.readCurrent === true, window)
  return useNativeChatTranscriptScroll({ ...options, readingHold })
}
