// Overhedge: the decision-alert settings, kept with upstream's notification settings (Settings ->
// Notifications -> Decisions). See OVERHEDGE.md, "Decision alerts".
import { isAgentNeedsInputAlert } from '../notifications/mobile-push-alert'

export const OVERHEDGE_DECISION_BUILT_IN_SOUNDS = [
  'two-tone',
  'bong',
  'thump',
  'blip',
  'sonar',
  'blop',
  'ding',
  'clack',
  'beep'
] as const

export type OverhedgeDecisionBuiltInSound = (typeof OVERHEDGE_DECISION_BUILT_IN_SOUNDS)[number]

/** `same` plays what every other notification plays; `none` is silent. */
export type OverhedgeDecisionSoundId = 'same' | 'none' | 'custom' | OverhedgeDecisionBuiltInSound

export type OverhedgeDecisionNotificationSettings = {
  /** Notify when a chat asks for a decision (a new `[!DECISION]` block). */
  overhedgeDecisionAlerts: boolean
  /** Chats notify only for decisions and permission/question prompts, not for finished turns. */
  overhedgeOnlyDecisions: boolean
  overhedgeDecisionSoundId: OverhedgeDecisionSoundId
  overhedgeDecisionSoundPath: string | null
}

export function overhedgeDecisionNotificationDefaults(): OverhedgeDecisionNotificationSettings {
  return {
    overhedgeDecisionAlerts: true,
    overhedgeOnlyDecisions: false,
    overhedgeDecisionSoundId: 'same',
    overhedgeDecisionSoundPath: null
  }
}

export function isOverhedgeDecisionBuiltInSound(
  value: unknown
): value is OverhedgeDecisionBuiltInSound {
  return OVERHEDGE_DECISION_BUILT_IN_SOUNDS.some((id) => id === value)
}

export function isOverhedgeDecisionSoundId(value: unknown): value is OverhedgeDecisionSoundId {
  return (
    value === 'same' ||
    value === 'none' ||
    value === 'custom' ||
    isOverhedgeDecisionBuiltInSound(value)
  )
}

/** Field by field from disk or an update: anything unknown keeps its default. */
export function normalizeOverhedgeDecisionNotificationSettings(
  candidate: Record<string, unknown>
): OverhedgeDecisionNotificationSettings {
  const defaults = overhedgeDecisionNotificationDefaults()
  const path = candidate.overhedgeDecisionSoundPath
  return {
    overhedgeDecisionAlerts:
      typeof candidate.overhedgeDecisionAlerts === 'boolean'
        ? candidate.overhedgeDecisionAlerts
        : defaults.overhedgeDecisionAlerts,
    overhedgeOnlyDecisions:
      typeof candidate.overhedgeOnlyDecisions === 'boolean'
        ? candidate.overhedgeOnlyDecisions
        : defaults.overhedgeOnlyDecisions,
    overhedgeDecisionSoundId: isOverhedgeDecisionSoundId(candidate.overhedgeDecisionSoundId)
      ? candidate.overhedgeDecisionSoundId
      : defaults.overhedgeDecisionSoundId,
    overhedgeDecisionSoundPath: typeof path === 'string' && path ? path : null
  }
}

/** Every decision notification's attention key starts with this. */
export const OVERHEDGE_DECISION_ATTENTION_PREFIX = 'overhedge-decision:'

export function isOverhedgeDecisionNotification(request: { attentionKey?: string }): boolean {
  return request.attentionKey?.startsWith(OVERHEDGE_DECISION_ATTENTION_PREFIX) === true
}

type GateRequest = {
  source: string
  agentState?: string
  surface?: 'terminal' | 'agent-session'
  attentionKey?: string
}

/** Upstream's per-source answer, adjusted: a decision follows the Decisions switch, and "Only
 *  decisions" drops a chat's finished-turn alerts (permission and question prompts still pass). */
export function overhedgeNotificationAllowed(
  settings: { enabled: boolean } & Partial<OverhedgeDecisionNotificationSettings>,
  request: GateRequest,
  upstreamAllowed: boolean
): boolean {
  if (isOverhedgeDecisionNotification(request)) {
    return settings.enabled && settings.overhedgeDecisionAlerts !== false
  }
  if (
    upstreamAllowed &&
    settings.overhedgeOnlyDecisions === true &&
    request.source === 'agent-task-complete' &&
    request.surface === 'agent-session' &&
    !isAgentNeedsInputAlert(request.source, request.agentState)
  ) {
    return false
  }
  return upstreamAllowed
}

/** A decision banner is silent when the decision has its own sound (or none). */
export function overhedgeDecisionBannerSilent(
  request: { attentionKey?: string },
  settings: Partial<OverhedgeDecisionNotificationSettings>
): boolean {
  return (
    isOverhedgeDecisionNotification(request) &&
    (settings.overhedgeDecisionSoundId ?? 'same') !== 'same'
  )
}
