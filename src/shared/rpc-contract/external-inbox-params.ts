// Overhedge: params of the external inbox RPC methods. See OVERHEDGE.md, "External inbox".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import {
  EXTERNAL_INBOX_SOURCES,
  externalInboxNameSchema,
  PRINCIPAL_KEY_HASH
} from '../chat-routing/external-inbox-contract'

const keyHash = () => z.string().regex(PRINCIPAL_KEY_HASH)
// The key itself is checked against the stored hash; only its size is bounded here.
const key = () => z.string().min(1).max(256)

export const ExternalInboxCapabilitiesParams = lazyZodSchema(() => z.object({}))

export const ExternalInboxPrincipalAddParams = lazyZodSchema(() =>
  z.object({
    principal: externalInboxNameSchema,
    source: z.enum(EXTERNAL_INBOX_SOURCES),
    key_hash: keyHash()
  })
)

export const ExternalInboxPrincipalRotateParams = lazyZodSchema(() =>
  z.object({ principal: externalInboxNameSchema, key_hash: keyHash() })
)

export const ExternalInboxRouteAddParams = lazyZodSchema(() =>
  z.object({
    route_id: externalInboxNameSchema,
    principal: externalInboxNameSchema,
    /** A user-given chat name on this host, or `orca_session_id:<id>`. */
    chat: z.string().min(1).max(512)
  })
)

export const ExternalInboxRouteRebindParams = lazyZodSchema(() =>
  z.object({
    route_id: externalInboxNameSchema,
    chat: z.string().min(1).max(512),
    /** Move input still owed to older generations to the new one (an explicit owner choice). */
    carry: z.boolean().optional()
  })
)

export const ExternalInboxRouteRemoveParams = lazyZodSchema(() =>
  z.object({ route_id: externalInboxNameSchema })
)

export const ExternalInboxRouteListParams = lazyZodSchema(() => z.object({}))

// The request is checked by the handler, so a bad one is answered as a refusal with its index.
export const ExternalInboxEnqueueParams = lazyZodSchema(() =>
  z.object({ request: z.unknown(), key: key() })
)

// A receipt names its route; external ids need the route they were sent to.
export const ExternalInboxStatusParams = lazyZodSchema(() =>
  z
    .object({
      route_id: externalInboxNameSchema.optional(),
      key: key(),
      receipt_id: z
        .string()
        .regex(/^xrc_[0-9a-f]{32}$/)
        .optional(),
      external_ids: z.array(z.string().min(1).max(256)).max(500).optional()
    })
    .refine((params) => params.receipt_id !== undefined || (params.external_ids?.length ?? 0) > 0, {
      message: 'receipt_id or external_ids is required'
    })
    .refine((params) => params.route_id !== undefined || params.receipt_id !== undefined, {
      message: 'route_id is required with external_ids alone'
    })
)

// Team orchestrators (OVERHEDGE.md): the host user names each routed chat's owner and project.
export const ExternalInboxTeamChatSetParams = lazyZodSchema(() =>
  z.object({
    chat: z.string().min(1).max(512),
    owner: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,57}$/),
    project: z.string().min(1).max(128).optional()
  })
)

export const ExternalInboxTeamChatRemoveParams = lazyZodSchema(() =>
  z.object({ chat: z.string().min(1).max(512) })
)

export const ExternalInboxTeamHostKeyParams = lazyZodSchema(() => z.object({}))
