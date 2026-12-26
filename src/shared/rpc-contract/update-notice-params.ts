import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import {
  UPDATE_NOTICE_ID,
  UpdateNoticeCommandSchema
} from '../update-notices/update-notice-contract'

const toolId = () => z.string().regex(UPDATE_NOTICE_ID)

export const UpdateNoticeListParams = lazyZodSchema(() => z.object({}))
export const UpdateNoticeSubscribeParams = lazyZodSchema(() => z.object({}))
export const UpdateNoticeUnsubscribeParams = lazyZodSchema(() =>
  z.object({ subscriptionId: z.string().min(1).max(512) })
)
/** `available` and `command` are what the person saw; the host refuses when the file says otherwise now. */
export const UpdateNoticeStartParams = lazyZodSchema(() =>
  z.object({ id: toolId(), available: z.string(), command: UpdateNoticeCommandSchema })
)
/** `input` must be one the run offers when it arrives. */
export const UpdateNoticeChooseParams = lazyZodSchema(() =>
  z.object({ id: toolId(), runId: z.uuid(), input: z.string().min(1).max(80) })
)
export const UpdateNoticeDismissRunParams = lazyZodSchema(() =>
  z.object({ id: toolId(), runId: z.uuid() })
)
