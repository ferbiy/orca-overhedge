// Overhedge: a click on a decision notification opens its chat (upstream's click routing sends
// `ui:focusEditorTab` with the chat's pane key); this then shows the chat's first open decision by
// pressing that decision's own "Show where this was asked" arrow in the answers panel, once the
// chat has drawn it. Only a chat a decision alert was sent for (in the last hour) reacts.
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { structuredAgentSessionDraftScopeKey } from '@/store/native-chat/drafts/native-chat-draft-scope'
import { readOpenDecisions } from '../decisions/decision-session-store'
import { attributeValue } from '../decisions/decision-pane-dom'
import { showDecisionInChat } from '../decisions/decision-show'

const PENDING_MS = 60 * 60 * 1000
const WAIT_MS = 8000
const STEP_MS = 100

const pending = new Map<string, number>()

export function noteDecisionNotified(sessionId: string, now = Date.now()): void {
  pending.set(sessionId, now + PENDING_MS)
}

/** The session a focus request opens, when a decision alert is waiting on it (taken once). */
export function takeNotifiedSession(paneKey: string | undefined, now = Date.now()): string | null {
  const sessionId = paneKey ? chatPaneKeySessionId(paneKey) : null
  const until = sessionId ? pending.get(sessionId) : undefined
  if (!sessionId || until === undefined) {
    return null
  }
  pending.delete(sessionId)
  return until >= now ? sessionId : null
}

export type ShowFirstDeps = {
  firstOpenId: (sessionId: string) => string | null
  findShowButton: (decisionId: string, sessionId: string) => { click: () => void } | null
  wait: (ms: number) => Promise<void>
}

const browserDeps: ShowFirstDeps = {
  firstOpenId: (sessionId) =>
    readOpenDecisions(structuredAgentSessionDraftScopeKey(sessionId))[0]?.id ?? null,
  findShowButton: (decisionId, sessionId) =>
    document.querySelector<HTMLElement>(
      `[data-overhedge-decision-show="${attributeValue(decisionId)}"]`
    ) ?? foldedShowButton(decisionId, sessionId),
  wait: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms))
}

/** Three or more decisions fold into a button whose popover is closed, so no row arrow is drawn:
 *  the show runs from that button, which sits in the chat's own pane. */
function foldedShowButton(decisionId: string, sessionId: string): { click: () => void } | null {
  const button = document.querySelector<HTMLElement>(
    `[data-overhedge-decisions-first="${attributeValue(decisionId)}"]`
  )
  const decision = readOpenDecisions(structuredAgentSessionDraftScopeKey(sessionId)).find(
    (open) => open.id === decisionId
  )
  if (!button || !decision) {
    return null
  }
  return {
    click: () => {
      void showDecisionInChat({
        from: button,
        decisionId,
        messageId: decision.messageId,
        sessionId
      })
    }
  }
}

/** Waits for the opened chat's panel, then shows its first open decision. */
export async function showFirstOpenDecision(
  sessionId: string,
  deps: ShowFirstDeps = browserDeps
): Promise<boolean> {
  for (let waited = 0; waited <= WAIT_MS; waited += STEP_MS) {
    const id = deps.firstOpenId(sessionId)
    const button = id ? deps.findShowButton(id, sessionId) : null
    if (button) {
      button.click()
      return true
    }
    await deps.wait(STEP_MS)
  }
  return false
}

export function resetDecisionClicksForTests(): void {
  pending.clear()
}
