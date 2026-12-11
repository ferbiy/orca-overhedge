// Overhedge: `agentSession.overhedgeOpenDecisions`, the decisions a chat waits on (its open
// `[!DECISION]` blocks), read by the chat's own host from its journal, so the sidebar and decision
// alerts know them for chats that are not open, on this computer or a paired server. See
// OVERHEDGE.md, "Decision alerts".
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const OVERHEDGE_OPEN_DECISIONS_METHOD = 'agentSession.overhedgeOpenDecisions'

/** A question is cut to this many characters in the answer (enough for a notification). */
export const OVERHEDGE_OPEN_DECISION_QUESTION_MAX = 300

// Not strict: a newer client's fields must not break an older host.
export const OverhedgeOpenDecisionsParams = lazyZodSchema(() =>
  z.object({ sessionId: z.string().min(1) })
)

export type OverhedgeOpenDecision = {
  /** Stable: `<messageId>#<index in its message>`. */
  id: string
  messageId: string
  question: string
}

export type OverhedgeOpenDecisions = {
  sessionId: string
  /** Oldest first, numbered as the chat numbers them (1 is the first). */
  open: OverhedgeOpenDecision[]
}

/** The decision sound chosen in Settings, read from this computer's own Orca (never a server's). */
export const OVERHEDGE_DECISION_SOUND_METHOD = 'overhedge.decisionSound'

export const OverhedgeDecisionSoundParams = lazyZodSchema(() =>
  z.object({
    /** A Test press plays even while macOS Focus is on. */
    force: z.boolean().optional()
  })
)

export type OverhedgeDecisionSound =
  | { ok: true; mimeType: string; base64: string; path: string }
  | { ok: false; reason: string }
