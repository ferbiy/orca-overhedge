// Overhedge: `externalInbox.*` callers and validation: only this host's owner outside any agent's
// session, nothing accepted on a refusal, no body or key in an answer. See OVERHEDGE.md, "External
// inbox".
import { afterEach, describe, expect, it } from 'vitest'
import { EXTERNAL_INBOX_METHODS } from '../../../../../shared/chat-routing/external-inbox-contract'
import { resetExternalInboxForTests } from '../../../../chat-routing/external-inbox/external-inbox-install'
import {
  createInboxRig,
  request,
  slackRecord,
  type Rig
} from '../../../../chat-routing/external-inbox/external-inbox.test-fixture'
import teammateClasses from '../../callers/teammate-method-classes.json'
import { EXTERNAL_INBOX_RPC_METHODS, externalInboxCallerRefusal } from './external-inbox-methods'

let rig: Rig | undefined
afterEach(() => {
  resetExternalInboxForTests(null)
  rig?.dispose()
  rig = undefined
})

type Handler = (params: unknown, ctx: unknown) => unknown
function handler(name: string): Handler {
  const method = EXTERNAL_INBOX_RPC_METHODS.find((entry) => entry.name === name)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests call each handler with its own params shape
  return method!.handler as unknown as Handler
}

const OWNER = {}
const AGENT = { orchestrationCaller: { orcaSessionId: 'orca-worker' } }
const PAIRED = { caller: { kind: 'paired-device' } }
const TEAMMATE = { callerScope: { kind: 'teammate' } }

describe('externalInbox.* callers', () => {
  it('allows this host owner (desktop or local CLI) and refuses everyone else', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test-only narrowing of a value this test built or a row of the inbox schema.
    expect(externalInboxCallerRefusal(OWNER as never)).toBeNull()
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test-only narrowing of a value this test built or a row of the inbox schema.
    expect(externalInboxCallerRefusal({ caller: { kind: 'local-cli' } } as never)).toBeNull()
    for (const ctx of [AGENT, PAIRED, TEAMMATE]) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test-only narrowing of a value this test built or a row of the inbox schema.
      expect(externalInboxCallerRefusal(ctx as never)).toMatchObject({ code: 'caller_refused' })
    }
  })

  it('is refused to teammates by the method classes, every method of it', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test-only narrowing of a value this test built or a row of the inbox schema.
    const refused = new Set((teammateClasses as { refused: string[] }).refused)
    for (const name of Object.values(EXTERNAL_INBOX_METHODS)) {
      expect(refused.has(name)).toBe(true)
    }
    expect(EXTERNAL_INBOX_RPC_METHODS.map((method) => method.name).sort()).toEqual(
      Object.values(EXTERNAL_INBOX_METHODS).sort()
    )
  })

  it('refuses an agent session or paired device before anything is accepted', async () => {
    rig = createInboxRig()
    resetExternalInboxForTests(rig.service)
    for (const ctx of [AGENT, PAIRED]) {
      const answer = await handler(EXTERNAL_INBOX_METHODS.enqueue)(
        { request: request(rig, [slackRecord(1)]), key: rig.key },
        ctx
      )
      expect(answer).toMatchObject({ status: 'refused', code: 'caller_refused' })
      expect(
        await handler(EXTERNAL_INBOX_METHODS.routeRemove)({ route_id: rig.routeId }, ctx)
      ).toMatchObject({ ok: false, code: 'caller_refused' })
    }
    expect(rig.service.listRoutes()[0]).toMatchObject({ state: 'active', pending: 0 })
  })

  it('names the bad record by index and echoes neither its text nor the key', async () => {
    rig = createInboxRig()
    resetExternalInboxForTests(rig.service)
    const secret = 'SECRET-BODY-should-never-echo'
    const answer = await handler(EXTERNAL_INBOX_METHODS.enqueue)(
      {
        request: request(rig, [
          slackRecord(1, { text: secret }),
          { ...slackRecord(2, { text: secret }), channel_id: 'C 2' }
        ]),
        key: rig.key
      },
      OWNER
    )
    expect(answer).toMatchObject({ status: 'refused', code: 'invalid_request', index: 1 })
    expect(JSON.stringify(answer)).not.toContain(secret)
    expect(JSON.stringify(answer)).not.toContain(rig.key)
    const bad = await handler(EXTERNAL_INBOX_METHODS.enqueue)(
      { request: { version: 2, records: [] }, key: rig.key },
      OWNER
    )
    expect(bad).toMatchObject({ status: 'refused', code: 'invalid_request' })
    expect(rig.service.listRoutes()[0]!.pending).toBe(0)
  })

  it('accepts a valid request from the owner, and answers status only with the key', async () => {
    rig = createInboxRig()
    resetExternalInboxForTests(rig.service)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test-only narrowing of a value this test built or a row of the inbox schema.
    const answer = (await handler(EXTERNAL_INBOX_METHODS.enqueue)(
      { request: request(rig, [slackRecord(1)]), key: rig.key },
      OWNER
    )) as { status: string; receipt_id: string }
    expect(answer.status).toBe('accepted')
    const status = handler(EXTERNAL_INBOX_METHODS.status)
    expect(await status({ receipt_id: answer.receipt_id, key: rig.key }, OWNER)).toMatchObject({
      ok: true,
      records: [{ seq: 1, state: 'accepted_pending' }]
    })
    expect(await status({ receipt_id: answer.receipt_id, key: 'oxk_wrong' }, OWNER)).toMatchObject({
      ok: false,
      code: 'unauthorized'
    })
    expect(
      JSON.stringify(await status({ receipt_id: answer.receipt_id, key: rig.key }, OWNER))
    ).not.toContain('message 1')
  })
})
