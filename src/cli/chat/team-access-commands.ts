// Overhedge: `orca chat team-access add|rotate` and `orca chat team-orchestrator set|remove`, the
// host user's setup of team orchestrators on the shared server. See OVERHEDGE.md, "Team
// orchestrators".
import { unlink, writeFile } from 'node:fs/promises'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { resolveCallerFilePath } from '../arguments/caller-file-path'
import { RuntimeClientError } from '../runtime/connection/types'
import { EXTERNAL_INBOX_METHODS as M } from '../../shared/chat-routing/external-inbox-contract'
import { newPrincipalKey, principalKeyHash } from '../../shared/chat-routing/external-inbox-key'
import {
  TEAM_PRINCIPAL_PREFIX,
  TEAM_SOURCE,
  TeamAccessFileSchema,
  type TeamAccessFile
} from '../../shared/overhedge-team/team-contract'

type Answer = { ok?: boolean; code?: string; message?: string; [key: string]: unknown }

async function call(ctx: HandlerContext, method: string, params: unknown): Promise<Answer> {
  const response = await ctx.client.call<Answer>(method, params).catch((error: unknown) => {
    if (error instanceof RuntimeClientError && error.code === 'method_not_found') {
      throw new RuntimeClientError(
        'incompatible_runtime',
        'The Orca running here has no team orchestrators (it needs an Overhedge build with externalInbox.team*). Nothing was changed.'
      )
    }
    throw error
  })
  const answer = response.result
  if (answer.ok === false) {
    throw new RuntimeClientError(answer.code ?? 'refused', answer.message ?? 'Refused.')
  }
  return answer
}

function print(ctx: HandlerContext, value: unknown, text: string): void {
  console.log(ctx.json ? JSON.stringify({ ok: true, result: value }, null, 2) : text)
}

/** Checks the flags, then fetches this server's key, before any principal changes. */
async function accessDraft(
  ctx: HandlerContext
): Promise<{ draft: Omit<TeamAccessFile, 'key'>; out: string }> {
  const person = getRequiredStringFlag(ctx.flags, 'person')
  const out = resolveCallerFilePath(getRequiredStringFlag(ctx.flags, 'out'), ctx.cwd)
  const host = await call(ctx, M.teamHostKey, {})
  const draft = {
    v: 1 as const,
    kind: 'orca-team-access' as const,
    server: getRequiredStringFlag(ctx.flags, 'server'),
    person,
    endpoint: getRequiredStringFlag(ctx.flags, 'endpoint'),
    hostPublicKeyB64: String(host.hostPublicKeyB64 ?? '')
  }
  const checked = TeamAccessFileSchema.safeParse({ ...draft, key: newPrincipalKey() })
  if (!checked.success) {
    const issue = checked.error.issues[0]
    throw new RuntimeClientError(
      'invalid_argument',
      `Bad ${issue?.path.join('.') || 'value'}: ${issue?.message ?? 'invalid'}. Nothing was changed.`
    )
  }
  return { draft, out }
}

/** A new key into a new owner-only access file; the host gets only its hash afterwards. */
async function writeAccess(out: string, access: TeamAccessFile): Promise<void> {
  try {
    await writeFile(out, `${JSON.stringify(access, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
  } catch (error) {
    const reason = error instanceof Error && 'code' in error ? String(error.code) : 'unwritable'
    throw new RuntimeClientError(
      'invalid_argument',
      `Could not create the access file (${reason}); it must not exist yet. Nothing was changed.`
    )
  }
}

async function issue(ctx: HandlerContext, rotate: boolean): Promise<void> {
  const { draft, out } = await accessDraft(ctx)
  const principal = `${TEAM_PRINCIPAL_PREFIX}${draft.person}`
  const key = newPrincipalKey()
  await writeAccess(out, { ...draft, key })
  const keyHash = principalKeyHash(key)
  const answer = await (
    rotate
      ? call(ctx, M.principalRotate, { principal, key_hash: keyHash })
      : call(ctx, M.principalAdd, { principal, source: TEAM_SOURCE, key_hash: keyHash })
  ).catch(async (error: unknown) => {
    // The host refused: a file with a key nobody accepts would only mislead.
    await unlink(out).catch(() => undefined)
    throw error
  })
  print(
    ctx,
    { principal, person: draft.person, file: out, rotated: rotate, ok: answer.ok },
    `Team access for ${draft.person} (${principal}) ${rotate ? 'rotated' : 'created'}; the access file is owner-only. Hand it to ${draft.person} only.`
  )
}

export const TEAM_ACCESS_HANDLERS: Record<string, CommandHandler> = {
  'chat team-access add': (ctx) => issue(ctx, false),
  'chat team-access rotate': (ctx) => issue(ctx, true),
  'chat team-orchestrator set': async (ctx) => {
    const project = getOptionalStringFlag(ctx.flags, 'project')
    const answer = await call(ctx, M.teamChatSet, {
      chat: getRequiredStringFlag(ctx.flags, 'chat'),
      owner: getRequiredStringFlag(ctx.flags, 'owner'),
      ...(project ? { project } : {})
    })
    print(
      ctx,
      answer,
      `${String(answer.chat)}: owner ${String(answer.owner)}, project ${String(answer.project ?? '-')}.`
    )
  },
  'chat team-orchestrator remove': async (ctx) => {
    const answer = await call(ctx, M.teamChatRemove, {
      chat: getRequiredStringFlag(ctx.flags, 'chat')
    })
    print(
      ctx,
      answer,
      answer.removed ? 'Owner and project forgotten.' : 'Nothing was set for that chat.'
    )
  }
}
