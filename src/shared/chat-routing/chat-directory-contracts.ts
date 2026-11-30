// Overhedge: `agent.chatDirectory`, every open chat this host can send to: its own and its paired
// servers'. See OVERHEDGE.md, "Send to any chat by name".
import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { openChatRowOf, type OpenChatRow } from '../chat-mentions/open-chat-contracts'

export const CHAT_DIRECTORY_METHOD = 'agent.chatDirectory'

/** One host's open chats, as the host that built the directory reaches it. */
export type ChatDirectoryHost = {
  /** `local` for the host that answered, `runtime:<environmentId>` for a server it paired. */
  hostId: string
  environmentId?: string
  /** This host's machine name, or the paired server's saved name. */
  label: string
  /** The `--on` value that reaches a paired server (its name when plain and unique, else its id). */
  selector?: string
  chats: OpenChatRow[]
  /** The server did not answer just now; its chats are unknown, not absent. */
  unreachable?: true
  /** The server runs an Orca older than `agent.listOpenChats`: chats only, no user names. */
  legacy?: true
}

export type ChatDirectory = { hosts: ChatDirectoryHost[] }

const directoryHost = lazyZodSchema(() =>
  z.object({
    hostId: z.string().min(1),
    environmentId: z.string().min(1).optional(),
    label: z.string(),
    selector: z.string().min(1).optional(),
    chats: z.array(z.unknown()),
    unreachable: z.literal(true).optional(),
    legacy: z.literal(true).optional()
  })
)

const directoryAnswer = lazyZodSchema(() => z.object({ hosts: z.array(z.unknown()) }))

/** A directory as the CLI reads it from its host: a bad host or row is skipped, never the rest. */
export function parseChatDirectory(answer: unknown): ChatDirectory | null {
  const parsed = directoryAnswer.safeParse(answer)
  if (!parsed.success) {
    return null
  }
  const hosts = parsed.data.hosts.flatMap((raw): ChatDirectoryHost[] => {
    const host = directoryHost.safeParse(raw)
    if (!host.success) {
      return []
    }
    const chats = host.data.chats.flatMap((row) => {
      const chat = openChatRowOf(row)
      return chat ? [chat] : []
    })
    return [{ ...host.data, chats }]
  })
  return { hosts }
}

const AGENT_NAMES: Record<string, string> = {
  claude: 'Claude',
  codex: 'Codex',
  gemini: 'Gemini',
  opencode: 'OpenCode'
}

/** `Claude chat`, `Codex chat`, `Claude terminal`: what kind of agent a row is. */
export function openChatKindLabel(kind: 'chat' | 'terminal', agent: string | null): string {
  const name = agent ? (AGENT_NAMES[agent] ?? agent) : null
  if (kind === 'terminal') {
    return name ? `${name} terminal` : 'agent terminal'
  }
  return name ? `${name} chat` : 'chat'
}
