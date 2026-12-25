import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  nativeChatFollowsNewMessages,
  nativeChatScrollsToLatestOnSend
} from '../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import { SettingsSwitchRow } from '../../settings/form-controls/SettingsFormControls'
import type { SettingsSearchEntry } from '../../settings/search/settings-search'
import { SearchableSetting } from '../../settings/section-layout/SearchableSetting'

/** What moves a chat to its latest message: a growing reply, and the reader's own send. */
export function ChatScrollSettings({
  entries: { followNewMessages, scrollToLatestOnSend },
  settings,
  updateSettings,
  forceVisible
}: {
  entries: Record<'followNewMessages' | 'scrollToLatestOnSend', SettingsSearchEntry>
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  forceVisible?: boolean
}): React.JSX.Element {
  const follows = nativeChatFollowsNewMessages(settings)
  const scrollsOnSend = nativeChatScrollsToLatestOnSend(settings)
  const rows = [
    {
      entry: followNewMessages,
      checked: follows,
      toggled: { nativeChatFollowNewMessages: !follows }
    },
    {
      entry: scrollToLatestOnSend,
      checked: scrollsOnSend,
      toggled: { nativeChatScrollToLatestOnSend: !scrollsOnSend }
    }
  ]
  return (
    <>
      {rows.map(({ entry, checked, toggled }) => (
        <SearchableSetting
          key={entry.targetSectionId}
          {...entry}
          id={entry.targetSectionId}
          forceVisible={forceVisible}
          className="max-w-none"
        >
          <SettingsSwitchRow
            label={entry.title}
            description={entry.description}
            checked={checked}
            ariaLabel={entry.title}
            onChange={() => updateSettings(toggled)}
          />
        </SearchableSetting>
      ))}
    </>
  )
}
