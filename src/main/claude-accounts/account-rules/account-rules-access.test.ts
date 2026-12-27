// Overhedge: only the host's owner (and the owner's own paired devices) may change which Claude
// account a chat uses or the rules that change it; a teammate of a shared agent never can.
import { expect, it } from 'vitest'
import { loadAllRpcMethods } from '../../runtime/rpc/methods/rpc-method-registry'
import {
  denyRpcMethodForCaller,
  type RpcCallerScope
} from '../../runtime/rpc/callers/rpc-caller-scope'

const ALL_RPC_METHODS = await loadAllRpcMethods()

const CHANGES = [
  'accounts.claudeAccountRuleAdd',
  'accounts.claudeAccountRuleRemove',
  'accounts.claudeAccountRuleSettings',
  'accounts.migrateClaudeChats'
]

const TEAMMATES: RpcCallerScope[] = [
  { kind: 'bot-share', botId: 'bot', accountId: 'teammate' },
  { kind: 'bot-share', botId: 'bot', accountId: 'teammate', workspaceTier: true },
  {
    kind: 'bot-share',
    botId: 'bot',
    accountId: 'teammate',
    workspaceTier: true,
    viewsOwnerList: true
  },
  { kind: 'mobile', delegated: true }
]

it('lets no teammate or phone change Claude accounts or account rules', () => {
  for (const name of CHANGES) {
    const method = ALL_RPC_METHODS.find((entry) => entry.name === name)
    expect(method, name).toBeDefined()
    expect(method?.permission, name).toBe('accounts-admin')
    for (const scope of TEAMMATES) {
      expect(
        denyRpcMethodForCaller(scope, name, method?.permission, method?.share),
        name
      ).not.toBeNull()
    }
    expect(
      denyRpcMethodForCaller({ kind: 'owner' }, name, method?.permission, method?.share)
    ).toBeNull()
  }
})
