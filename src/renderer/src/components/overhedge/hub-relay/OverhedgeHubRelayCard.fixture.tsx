import { defineFixture } from '../../../component-fixtures/component-fixture'
import { HubRelayCardView } from './OverhedgeHubRelayCardStack'

// A chat on server-a asks this computer to relay to a chat on build-b; a person answers here.
export const card = defineFixture({
  width: 760,
  render: () => (
    <HubRelayCardView
      card={{
        messageId: 'msg_relay_1',
        environmentId: 'env_a',
        serverName: 'server-a',
        rootSession: 'orca_session_id:root-1',
        from: 'release-notes',
        target: 'orca_session_id:claude_5f2c',
        targetEnvironmentId: 'env_b',
        targetServerName: 'build-b',
        subject: 'Is the build green?',
        createdAt: '2026-12-07 10:00:00'
      }}
      submitting={undefined}
      onDecide={() => {}}
    />
  )
})

export const submitting = defineFixture({
  width: 760,
  render: () => (
    <HubRelayCardView
      card={{
        messageId: 'msg_relay_2',
        environmentId: 'env_a',
        serverName: null,
        rootSession: 'orca_session_id:root-1',
        from: 'term_x',
        target: 'term_7',
        targetEnvironmentId: 'env_b',
        targetServerName: 'build-b',
        subject: '',
        createdAt: '2026-12-07 10:00:00'
      }}
      submitting="always"
      onDecide={() => {}}
    />
  )
})
