// Overhedge: `orca chat enqueue-external | external-status | external-capabilities |
// external-principal | external-route`, the CLI of the external inbox. See OVERHEDGE.md,
// "External inbox" and decisions/external-inbox/api.md.
import { readFile, writeFile } from 'node:fs/promises'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import {
  getOptionalStringFlag,
  getRepeatedStringFlag,
  getRequiredStringFlag
} from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { resolveCallerFilePath } from '../arguments/caller-file-path'
import { RuntimeClientError } from '../runtime/connection/types'
import {
  EXTERNAL_INBOX_METHODS as M,
  type ExternalInboxEnqueueResult
} from '../../shared/chat-routing/external-inbox-contract'
import { newPrincipalKey, principalKeyHash } from '../../shared/chat-routing/external-inbox-key'
import { TEAM_ACCESS_HANDLERS } from './team-access-commands'

type Answer = { ok?: boolean; code?: string; message?: string; [key: string]: unknown }

async function call<T>(ctx: HandlerContext, method: string, params: unknown): Promise<T> {
  const response = await ctx.client.call<T>(method, params).catch((error: unknown) => {
    if (error instanceof RuntimeClientError && error.code === 'method_not_found') {
      // Fail closed on a host that predates the inbox: nothing was accepted.
      throw new RuntimeClientError(
        'incompatible_runtime',
        'The Orca running here has no external inbox (it needs an Overhedge build with externalInbox.*). Nothing was accepted.'
      )
    }
    throw error
  })
  return response.result
}

function print(ctx: HandlerContext, value: unknown, text: string): void {
  console.log(ctx.json ? JSON.stringify({ ok: true, result: value }, null, 2) : text)
}

/** An `{ ok: false }` answer becomes the command's error, with its code for `--json` callers. */
function requireOk<T extends Answer>(answer: T): T {
  if (answer.ok === false) {
    throw new RuntimeClientError(
      answer.code ?? 'refused',
      answer.message ?? 'Refused.',
      'candidates' in answer ? { candidates: answer.candidates } : undefined
    )
  }
  return answer
}

async function readKey(ctx: HandlerContext): Promise<string> {
  const path = resolveCallerFilePath(getRequiredStringFlag(ctx.flags, 'key-file'), ctx.cwd)
  try {
    return (await readFile(path, 'utf8')).trim()
  } catch (error) {
    const reason = error instanceof Error && 'code' in error ? String(error.code) : 'unreadable'
    throw new RuntimeClientError('invalid_argument', `Could not read the key file (${reason}).`)
  }
}

/** A new key, written owner-only to a file that must not exist yet; the host gets only its hash. */
async function writeNewKey(ctx: HandlerContext): Promise<string> {
  const path = resolveCallerFilePath(getRequiredStringFlag(ctx.flags, 'key-file'), ctx.cwd)
  const key = newPrincipalKey()
  try {
    await writeFile(path, `${key}\n`, { mode: 0o600, flag: 'wx' })
  } catch (error) {
    const reason = error instanceof Error && 'code' in error ? String(error.code) : 'unwritable'
    throw new RuntimeClientError(
      'invalid_argument',
      `Could not create the key file (${reason}); it must not exist yet.`
    )
  }
  return key
}

function enqueueText(result: ExternalInboxEnqueueResult): string {
  if (result.status !== 'accepted') {
    return ''
  }
  const counts = { accepted: 0, duplicate: 0, alias: 0 }
  for (const record of result.records) {
    counts[record.disposition] += 1
  }
  return [
    `Accepted (durable) on route ${result.route_id} generation ${result.route_generation}${result.replayed ? ', the original receipt' : ''}: ${counts.accepted} new, ${counts.duplicate} duplicate, ${counts.alias} alias. Not yet read by the chat.`,
    `receipt: ${result.receipt_id}`,
    `Status: orca chat external-status --receipt ${result.receipt_id} --key-file <key file>`
  ].join('\n')
}

export const EXTERNAL_INBOX_HANDLERS: Record<string, CommandHandler> = {
  ...TEAM_ACCESS_HANDLERS,
  'chat external-capabilities': async (ctx) => {
    const result = await call<unknown>(ctx, M.capabilities, {})
    print(ctx, result, JSON.stringify(result, null, 2))
  },
  'chat external-principal add': async (ctx) => {
    const principal = getRequiredStringFlag(ctx.flags, 'principal')
    const source = getOptionalStringFlag(ctx.flags, 'source') ?? 'slack'
    const key = await writeNewKey(ctx)
    const answer = requireOk(
      await call<Answer>(ctx, M.principalAdd, {
        principal,
        source,
        key_hash: principalKeyHash(key)
      })
    )
    print(
      ctx,
      answer,
      `Principal ${principal} (${source}) added; its key is in the key file (owner-only). Give it only to the helper.`
    )
  },
  'chat external-principal rotate': async (ctx) => {
    const principal = getRequiredStringFlag(ctx.flags, 'principal')
    const key = await writeNewKey(ctx)
    const answer = requireOk(
      await call<Answer>(ctx, M.principalRotate, { principal, key_hash: principalKeyHash(key) })
    )
    print(
      ctx,
      answer,
      `Principal ${principal} has a new key in the new key file; the old key no longer works.`
    )
  },
  'chat external-route add': async (ctx) => {
    const answer = requireOk(
      await call<Answer>(ctx, M.routeAdd, {
        route_id: getRequiredStringFlag(ctx.flags, 'route'),
        principal: getRequiredStringFlag(ctx.flags, 'principal'),
        chat: getRequiredStringFlag(ctx.flags, 'chat')
      })
    )
    print(ctx, answer, `Route added: ${JSON.stringify(answer.route)}`)
  },
  'chat external-route rebind': async (ctx) => {
    const answer = requireOk(
      await call<Answer>(ctx, M.routeRebind, {
        route_id: getRequiredStringFlag(ctx.flags, 'route'),
        chat: getRequiredStringFlag(ctx.flags, 'chat'),
        ...(ctx.flags.has('carry') ? { carry: true } : {})
      })
    )
    print(
      ctx,
      answer,
      `Route rebound (carried ${String(answer.carried)} record(s)): ${JSON.stringify(answer.route)}`
    )
  },
  'chat external-route remove': async (ctx) => {
    const answer = requireOk(
      await call<Answer>(ctx, M.routeRemove, {
        route_id: getRequiredStringFlag(ctx.flags, 'route')
      })
    )
    print(ctx, answer, 'Route removed; its accepted records are kept (fenced).')
  },
  'chat external-route list': async (ctx) => {
    const answer = requireOk(await call<Answer>(ctx, M.routeList, {}))
    print(ctx, answer, JSON.stringify(answer.routes, null, 2))
  },
  'chat enqueue-external': async (ctx) => {
    const text = (await readTextOrFileFlag(ctx.flags, ctx.cwd, 'input', true)) ?? ''
    let request: unknown
    try {
      request = JSON.parse(text)
    } catch {
      throw new RuntimeClientError(
        'invalid_request',
        'The input is not JSON. Nothing was accepted.'
      )
    }
    const result = await call<ExternalInboxEnqueueResult>(ctx, M.enqueue, {
      request,
      key: await readKey(ctx)
    })
    if (result.status === 'refused') {
      throw new RuntimeClientError(result.code, result.message, {
        retryable: result.retryable,
        ...(result.index !== undefined ? { index: result.index } : {})
      })
    }
    print(ctx, result, enqueueText(result))
  },
  'chat external-status': async (ctx) => {
    const receipt = getOptionalStringFlag(ctx.flags, 'receipt')
    const externalIds = getRepeatedStringFlag(ctx.flags, 'external-id')
    if (!receipt && externalIds.length === 0) {
      throw new RuntimeClientError('invalid_argument', 'Pass --receipt <id> or --external-id <id>.')
    }
    const route = getOptionalStringFlag(ctx.flags, 'route')
    const answer = requireOk(
      await call<Answer>(ctx, M.status, {
        key: await readKey(ctx),
        ...(route ? { route_id: route } : {}),
        ...(receipt ? { receipt_id: receipt } : {}),
        ...(externalIds.length > 0 ? { external_ids: externalIds } : {})
      })
    )
    print(ctx, answer, JSON.stringify(answer, null, 2))
  }
}
