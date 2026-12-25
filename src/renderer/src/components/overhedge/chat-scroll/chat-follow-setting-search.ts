import { translate } from '@/i18n/i18n'
import type { SettingsSearchEntry } from '../../settings/search/settings-search'
import { translateSearchKeyword } from '../../settings/search/settings-search-keywords'

export const getChatFollowSettingEntry = (): SettingsSearchEntry => ({
  targetSectionId: 'chat-follow-new-messages',
  title: translate('overhedge.chatScroll.followTitle', 'Follow new messages'),
  description: translate(
    'overhedge.chatScroll.followCopy',
    'Keep scrolling as a reply grows. When off, the chat stops once your message reaches the top, so you can read from there.'
  ),
  keywords: [...translateSearchKeyword('overhedge.chatScroll.followSearchAuto', 'autoscroll')]
})
