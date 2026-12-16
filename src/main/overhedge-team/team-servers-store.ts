// Overhedge: this computer's team server entries (team access files the person added). Each holds a
// team key that can only read orchestrator status and message orchestrators on that server; it is
// kept owner-only in userData and never returned to the window. See OVERHEDGE.md, "Team
// orchestrators".
import { randomUUID } from 'node:crypto'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import * as z from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import {
  TeamAccessFileSchema,
  type TeamAccessFile
} from '../../shared/overhedge-team/team-contract'
import type { OverhedgeTeamServer } from '../../shared/rpc-contract/overhedge-team-params'

export const TEAM_SERVERS_FILE = 'overhedge-team-servers.json'

export type TeamServerEntry = TeamAccessFile & { id: string; addedAt: number }

const StoredSchema = lazyZodSchema(() =>
  z.object({
    v: z.literal(1),
    servers: z.array(z.unknown())
  })
)

function entryOf(value: unknown): TeamServerEntry | null {
  const access = TeamAccessFileSchema.safeParse(value)
  if (!access.success || !value || typeof value !== 'object') {
    return null
  }
  const id = 'id' in value && typeof value.id === 'string' ? value.id : null
  const addedAt = 'addedAt' in value && typeof value.addedAt === 'number' ? value.addedAt : 0
  return id ? { ...access.data, id, addedAt } : null
}

/** What the window sees of an entry: never the key. */
export function publicTeamServer(entry: TeamServerEntry): OverhedgeTeamServer {
  return { id: entry.id, server: entry.server, person: entry.person, endpoint: entry.endpoint }
}

export class TeamServersStore {
  private cache: TeamServerEntry[] | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(private readonly path: string) {}

  static inUserData(userData: string): TeamServersStore {
    return new TeamServersStore(join(userData, TEAM_SERVERS_FILE))
  }

  async list(): Promise<TeamServerEntry[]> {
    if (this.cache) {
      return this.cache
    }
    try {
      const parsed = StoredSchema.safeParse(JSON.parse(await readFile(this.path, 'utf8')))
      this.cache = parsed.success
        ? parsed.data.servers.map(entryOf).filter((entry): entry is TeamServerEntry => !!entry)
        : []
    } catch {
      this.cache = []
    }
    return this.cache
  }

  async get(id: string): Promise<TeamServerEntry | null> {
    return (await this.list()).find((entry) => entry.id === id) ?? null
  }

  /** Adds a team access file's contents; the same person on the same server replaces the old one. */
  async add(accessText: string, now: number): Promise<TeamServerEntry> {
    let raw: unknown
    try {
      raw = JSON.parse(accessText)
    } catch {
      throw new Error('This is not a team access file (it is not JSON).')
    }
    const access = TeamAccessFileSchema.safeParse(raw)
    if (!access.success) {
      throw new Error('This is not a valid team access file.')
    }
    const entry: TeamServerEntry = { ...access.data, id: randomUUID(), addedAt: now }
    const kept = (await this.list()).filter(
      (other) => !(other.endpoint === entry.endpoint && other.person === entry.person)
    )
    await this.save([...kept, entry])
    return entry
  }

  async remove(id: string): Promise<boolean> {
    const servers = await this.list()
    const kept = servers.filter((entry) => entry.id !== id)
    if (kept.length === servers.length) {
      return false
    }
    await this.save(kept)
    return true
  }

  private async save(servers: TeamServerEntry[]): Promise<void> {
    this.cache = servers
    const write = async (): Promise<void> => {
      await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
      const staged = `${this.path}.${process.pid}.tmp`
      await writeFile(staged, JSON.stringify({ v: 1, servers }, null, 2), { mode: 0o600 })
      await chmod(staged, 0o600).catch(() => undefined)
      await rename(staged, this.path)
    }
    this.writing = this.writing.then(write, write)
    await this.writing
  }
}
