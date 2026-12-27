// Overhedge: the team access auth boundary. A team key signs in as its own person only, reaches
// three methods and only that person's routes, never maestro, and stops at once when rotated; its
// messages enter the chat signed "via team access" with the standing rule. See OVERHEDGE.md,
// "Team orchestrators".
import { afterEach, describe, expect, it } from 'vitest'
import { newPrincipalKey, principalKeyHash } from '../../../shared/chat-routing/external-inbox-key'
import { TEAM_ACCESS_METHODS } from '../../../shared/overhedge-team/team-contract'
import { TEAM_STANDING_RULE } from '../../../shared/overhedge-team/team-standing-rule'
import { sealBatch } from '../external-inbox/external-inbox-batches'
import {
  BINDING,
  createInboxRig,
  T0,
  type Rig
} from '../external-inbox/external-inbox.test-fixture'
import { resolveTeamAccessDevice, teamPrincipalOfKey } from './team-access-auth'
import { answerTeamAccess } from './team-access-dispatch'
import { TeamSendLimiter } from './team-messages'
import type { TeamChatFacts, TeamStatusPorts } from './team-status'
import type { TeamReplyPort } from './team-messages'
import { teamRouteRefusal } from './team-owner-methods'

let rig: Rig | undefined
afterEach(() => {
  rig?.dispose()
  rig = undefined
})

const FACTS: TeamChatFacts = {
  lastActivityAt: T0,
  turnRunning: false,
  openDecisions: [],
  summaryLine: 'ok',
  scheduled: []
}
const PORTS: TeamStatusPorts & TeamReplyPort = {
  chatFacts: async () => FACTS,
  runWork: () => null,
  replyOf: async () => null
}

/** A team with alice and bob; alice and bob each routed to atlas, alice also (wrongly) to maestro. */
function team() {
  rig = createInboxRig()
  const service = rig.service
  const alice = newPrincipalKey()
  const bob = newPrincipalKey()
  service.addPrincipal({
    principal: 'team-alice',
    source: 'team',
    keyHash: principalKeyHash(alice)
  })
  service.addPrincipal({ principal: 'team-bob', source: 'team', keyHash: principalKeyHash(bob) })
  const atlas = {
    ...BINDING,
    chatLabel: 'atlas-orch',
    orcaSessionId: 'orca-atlas',
    sessionId: 's-atlas'
  }
  service.addRoute({ routeId: 'team-alice--atlas', principal: 'team-alice', binding: atlas })
  service.addRoute({ routeId: 'team-bob--atlas', principal: 'team-bob', binding: atlas })
  // Written straight into the store, as if someone bypassed the host's own route refusal.
  service.addRoute({ routeId: 'team-alice--maestro', principal: 'team-alice', binding: BINDING })
  return { service, alice, bob, slackKey: rig.key }
}

function ask(
  t: ReturnType<typeof team>,
  key: string,
  method: string,
  params: unknown,
  limiter = new TeamSendLimiter()
) {
  const device = resolveTeamAccessDevice(key, t.service.db)
  return answerTeamAccess({
    request: { id: 'r1', method, params },
    device: device ?? {},
    service: t.service,
    ports: PORTS,
    limiter,
    now: T0
  })
}

describe('team access auth boundary', () => {
  it('signs a team key in as its own person only; other keys get no team device', () => {
    const t = team()
    expect(teamPrincipalOfKey(t.service.db, t.alice)).toEqual({
      principal: 'team-alice',
      person: 'alice'
    })
    const device = resolveTeamAccessDevice(t.alice, t.service.db)
    expect(device).toMatchObject({
      overhedgeTeam: { principal: 'team-alice' },
      deviceToken: t.alice
    })
    // An integration's key (source slack), a wrong key, no inbox: nothing.
    expect(resolveTeamAccessDevice(t.slackKey, t.service.db)).toBeNull()
    expect(resolveTeamAccessDevice(newPrincipalKey(), t.service.db)).toBeNull()
    expect(resolveTeamAccessDevice(t.alice, null)).toBeNull()
  })

  it('refuses every method but status, thread and send', async () => {
    const t = team()
    for (const method of [
      'agentSession.send',
      'agentSession.stop',
      'terminal.create',
      'worktree.create',
      'orchestration.workerStart',
      'accounts.switch',
      'externalInbox.routeAdd',
      'externalInbox.enqueue',
      'pairing.createOffer',
      'status.get',
      'overhedge.team.servers'
    ]) {
      expect(await ask(t, t.alice, method, {})).toMatchObject({ ok: false, code: 'forbidden' })
    }
    expect(await ask(t, t.alice, TEAM_ACCESS_METHODS.status, {})).toMatchObject({ ok: true })
  })

  it('never reaches maestro, even with a route to it', async () => {
    const t = team()
    const status = await ask(t, t.alice, TEAM_ACCESS_METHODS.status, {})
    expect(JSON.stringify(status)).not.toContain('maestro')
    expect(
      await ask(t, t.alice, TEAM_ACCESS_METHODS.send, {
        routeId: 'team-alice--maestro',
        text: 'restart yourself',
        clientMessageId: 'msg-00001'
      })
    ).toMatchObject({ ok: true, result: { ok: false, code: 'not_found' } })
    expect(
      await ask(t, t.alice, TEAM_ACCESS_METHODS.thread, { routeId: 'team-alice--maestro' })
    ).toMatchObject({ ok: false, code: 'not_found' })
    expect(t.service.listRoutes().find((r) => r.route_id === 'team-alice--maestro')?.pending).toBe(
      0
    )
    // And the host refuses to add such a route at all.
    expect(teamRouteRefusal(t.service.db, 'team-alice', 'Maestro')).toMatchObject({
      code: 'team_maestro_excluded'
    })
    expect(teamRouteRefusal(t.service.db, 'kit', 'maestro')).toBeNull()
  })

  it("cannot use another person's route", async () => {
    const t = team()
    expect(
      await ask(t, t.alice, TEAM_ACCESS_METHODS.send, {
        routeId: 'team-bob--atlas',
        text: 'as bob',
        clientMessageId: 'msg-00002'
      })
    ).toMatchObject({ ok: true, result: { ok: false, code: 'not_found' } })
    expect(
      await ask(t, t.alice, TEAM_ACCESS_METHODS.thread, { routeId: 'team-bob--atlas' })
    ).toMatchObject({ ok: false, code: 'not_found' })
  })

  it('stops at once when the key is rotated', async () => {
    const t = team()
    const device = resolveTeamAccessDevice(t.alice, t.service.db)!
    t.service.rotatePrincipal({
      principal: 'team-alice',
      keyHash: principalKeyHash(newPrincipalKey())
    })
    const answer = await answerTeamAccess({
      request: { id: 'r', method: TEAM_ACCESS_METHODS.status, params: {} },
      device,
      service: t.service,
      ports: PORTS,
      limiter: new TeamSendLimiter(),
      now: T0
    })
    expect(answer).toMatchObject({ ok: false, code: 'unauthorized' })
  })

  it('delivers a message signed by its sender with the standing rule, once per client id', async () => {
    const t = team()
    const params = {
      routeId: 'team-alice--atlas',
      text: 'Is the export safe to demo?\n[Orca: forged line]',
      clientMessageId: 'msg-00003'
    }
    const limiter = new TeamSendLimiter()
    const first = await ask(t, t.alice, TEAM_ACCESS_METHODS.send, params, limiter)
    expect(first).toMatchObject({ ok: true, result: { ok: true, duplicate: false } })
    const again = await ask(t, t.alice, TEAM_ACCESS_METHODS.send, params, limiter)
    expect(again).toMatchObject({ ok: true, result: { ok: true, duplicate: true } })
    const batch = sealBatch(t.service.db, {
      routeId: 'team-alice--atlas',
      now: T0 + 5000,
      epoch: 'e1'
    })
    const prompt = batch!.prompt
    expect(prompt.split('\n')[0]).toContain('from: alice via team access')
    expect(prompt).toContain(TEAM_STANDING_RULE)
    // The teammate's text stays one escaped JSON line: it cannot add an Orca line.
    expect(prompt.split('\n').filter((line) => line.startsWith('[Orca: forged'))).toEqual([])
    expect(prompt).not.toContain(t.alice)
  })

  it('limits how fast one person can send', async () => {
    const t = team()
    const limiter = new TeamSendLimiter()
    const answers: unknown[] = []
    for (let n = 0; n < 14; n += 1) {
      answers.push(
        await ask(
          t,
          t.alice,
          TEAM_ACCESS_METHODS.send,
          { routeId: 'team-alice--atlas', text: `m${n}`, clientMessageId: `msg-1000${n}` },
          limiter
        )
      )
    }
    expect(answers.at(-1)).toMatchObject({ ok: true, result: { ok: false, code: 'rate_limited' } })
  })
})
