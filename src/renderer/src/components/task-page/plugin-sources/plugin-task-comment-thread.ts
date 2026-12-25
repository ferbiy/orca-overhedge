// Overhedge: the comments of a plugin task, read only when asked for; see
// docs/reference/plugin-authoring.md "Editing a task".
import type { PluginTaskComment } from '../../../../../shared/plugins/tasks/plugin-task-edit-schema'
import {
  invokePluginTaskOperation,
  type PluginCommandInvoker,
  type PluginTaskSourceTarget
} from './plugin-task-source-client'

export type PluginTaskThreadComment = PluginTaskComment & { sending?: boolean }

export type PluginTaskCommentThreadState = {
  /** Oldest first, as shown. */
  comments: PluginTaskThreadComment[]
  olderCursor: string | null
  loading: 'latest' | 'older' | null
  loadError: string | null
  draft: string
  sendError: string | null
}

export type PluginTaskCommentThread = {
  subscribe: (listener: () => void) => () => void
  getState: () => PluginTaskCommentThreadState
  loadLatest: () => void
  loadOlder: () => void
  setDraft: (text: string) => void
  send: () => void
}

/** Unsent text by task, so opening another task and coming back keeps it. */
const drafts = new Map<string, string>()

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createPluginTaskCommentThread(args: {
  target: PluginTaskSourceTarget
  itemId: string
  /** A refusal after the pane closed; the text is back in the task's draft. */
  onUnseenError?: (message: string) => void
  invoke?: PluginCommandInvoker
}): PluginTaskCommentThread {
  const { target, itemId, onUnseenError, invoke } = args
  const draftKey = JSON.stringify([target.pluginKey, target.sourceId, itemId])
  const listeners = new Set<() => void>()
  let sent = 0
  let state: PluginTaskCommentThreadState = {
    comments: [],
    olderCursor: null,
    loading: null,
    loadError: null,
    draft: drafts.get(draftKey) ?? '',
    sendError: null
  }

  const update = (change: Partial<PluginTaskCommentThreadState>): void => {
    state = { ...state, ...change }
    listeners.forEach((listener) => listener())
  }
  const setDraft = (draft: string): void => {
    if (draft) {
      drafts.set(draftKey, draft)
    } else {
      drafts.delete(draftKey)
    }
    update({ draft })
  }

  const load = async (cursor: string | null): Promise<void> => {
    if (state.loading) {
      return
    }
    update({ loading: cursor ? 'older' : 'latest', loadError: null })
    // Why: a comment posted while the latest page loads may be missing from it.
    const before = new Set(state.comments.map((comment) => comment.id))
    try {
      const page = await invokePluginTaskOperation(
        target,
        itemId,
        'comments.list',
        cursor ? { cursor } : {},
        invoke
      )
      const loaded = page.comments.toReversed()
      const ids = new Set(loaded.map((comment) => comment.id))
      const kept = state.comments.filter(
        (comment) => !ids.has(comment.id) && (cursor || comment.sending || !before.has(comment.id))
      )
      update({
        comments: [...loaded, ...kept],
        olderCursor: page.nextCursor ?? null,
        loading: null
      })
    } catch (error) {
      update({ loading: null, loadError: errorText(error) })
    }
  }

  const post = async (text: string): Promise<void> => {
    const id = `sending:${++sent}`
    setDraft('')
    update({
      comments: [...state.comments, { id, bodyMarkdown: text, sending: true }],
      sendError: null
    })
    try {
      const { comment } = await invokePluginTaskOperation(
        target,
        itemId,
        'comments.add',
        { text },
        invoke
      )
      update({
        comments: state.comments
          .filter((entry) => entry.id !== comment.id)
          .map((entry) => (entry.id === id ? comment : entry))
      })
    } catch (error) {
      setDraft(state.draft ? `${text}\n\n${state.draft}` : text)
      update({
        comments: state.comments.filter((entry) => entry.id !== id),
        sendError: errorText(error)
      })
      if (listeners.size === 0) {
        onUnseenError?.(errorText(error))
      }
    }
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getState: () => state,
    loadLatest: () => void load(null),
    loadOlder: () => void (state.olderCursor && load(state.olderCursor)),
    setDraft,
    send: () => {
      const text = state.draft.trim()
      if (text) {
        void post(text)
      }
    }
  }
}
