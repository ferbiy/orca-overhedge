// Overhedge: the wire shape of a desktop's open-chat roster on its pulls from a paired server
// (server -> Mac chat delivery, OVERHEDGE.md). A leaf module (zod only): upstream's peer-mail params
// import it, and those reach the phone page, whose chunk budget has no room for more modules.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

/** The most chats a desktop names on one pull; the newest go first. */
export const CLIENT_CHAT_ROSTER_MAX = 200

/** The field a pull's `clientAsks` carries. `allowed`: whether a person on the desktop lets this
 *  server's chats message its chats; `rows` is empty unless they do. An older desktop omits the
 *  field, so the server knows it can't take chat mail; a malformed one is dropped, never the pull. */
export const ClientChatRosterWire = lazyZodSchema(() =>
  z.object({
    allowed: z.boolean(),
    rows: z.array(z.unknown()).max(CLIENT_CHAT_ROSTER_MAX)
  })
)
export type ClientChatRosterWire = z.infer<typeof ClientChatRosterWire>
