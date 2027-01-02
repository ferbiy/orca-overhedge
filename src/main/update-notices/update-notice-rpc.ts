import { randomUUID } from 'node:crypto'
import {
  UPDATE_NOTICE_METHOD as METHOD,
  type UpdateNoticeStartResult
} from '#shared/update-notices/update-notice-contract'
import {
  UpdateNoticeChooseParams,
  UpdateNoticeDismissRunParams,
  UpdateNoticeListParams,
  UpdateNoticeStartParams,
  UpdateNoticeSubscribeParams,
  UpdateNoticeUnsubscribeParams
} from '#shared/rpc-contract/update-notice-params'
import { defineMethod, defineStreamingMethod } from '../runtime/rpc/core'
import { isConsentDesktop } from '../runtime/rpc/methods/host-management/agent-cli-consent-desktop'
import { updateNoticeService } from './update-notice-service'

const PERSON_ONLY =
  'Only a person can do this, from an Orca window of this host or one paired with it.'

export const UPDATE_NOTICE_METHODS = [
  defineMethod({
    name: METHOD.list,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: UpdateNoticeListParams,
    handler: (_params, { runtime }) => updateNoticeService().snapshot(runtime)
  }),
  defineStreamingMethod({
    name: METHOD.subscribe,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: UpdateNoticeSubscribeParams,
    handler: (_params, ctx, emit) =>
      new Promise<void>((resolve) => {
        if (ctx.signal?.aborted) {
          resolve()
          return
        }
        const key = `update-notices:${ctx.connectionId ?? 'local'}:${randomUUID()}`
        const close = (): void => ctx.runtime.parts.events.subscriptions.cleanup(key)
        const stop = updateNoticeService().subscribe(ctx.runtime, emit)
        ctx.runtime.parts.events.subscriptions.register(
          key,
          () => {
            stop()
            ctx.signal?.removeEventListener('abort', close)
            // A relay holds a stream's id until its end frame.
            emit({ type: 'end' })
            resolve()
          },
          ctx.connectionId,
          ctx.requestId
        )
        ctx.signal?.addEventListener('abort', close, { once: true })
      })
  }),
  defineMethod({
    name: METHOD.unsubscribe,
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: UpdateNoticeUnsubscribeParams,
    handler: ({ subscriptionId }, { runtime, connectionId }): { unsubscribed: true } => {
      runtime.parts.events.subscriptions.releaseByRequest(connectionId, subscriptionId)
      return { unsubscribed: true }
    }
  }),
  defineMethod({
    name: METHOD.start,
    permission: 'host-admin',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: UpdateNoticeStartParams,
    handler: async (params, context): Promise<UpdateNoticeStartResult> => {
      // An update can change an agent's own rules, so no agent, CLI or plugin may start one.
      if (!isConsentDesktop(context)) {
        return { ok: false, reason: 'person-only', message: PERSON_ONLY }
      }
      const service = updateNoticeService()
      const result = await service.runs.start(params, context.runtime)
      void service.publish()
      return result
    }
  }),
  defineMethod({
    name: METHOD.choose,
    permission: 'host-admin',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: UpdateNoticeChooseParams,
    handler: async (params, context): Promise<{ sent: boolean }> => {
      if (!isConsentDesktop(context)) {
        return { sent: false }
      }
      const service = updateNoticeService()
      const sent = await service.runs.choose(params, context.runtime)
      void service.publish()
      return { sent }
    }
  }),
  defineMethod({
    name: METHOD.dismissRun,
    permission: 'host-admin',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: UpdateNoticeDismissRunParams,
    // The steps a run left for a person stay until that person has seen them.
    handler: async ({ id, runId }, context): Promise<{ dismissed: boolean }> => {
      if (!isConsentDesktop(context)) {
        return { dismissed: false }
      }
      const service = updateNoticeService()
      const dismissed = await service.runs.dismiss(id, runId, context.runtime)
      void service.publish()
      return { dismissed }
    }
  })
]
