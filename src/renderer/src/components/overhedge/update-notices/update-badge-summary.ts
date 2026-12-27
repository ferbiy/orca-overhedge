import type { UpdateNoticeTool } from '../../../../../shared/update-notices/update-notice-contract'

export type UpdateBadgeTool = { id: string; name: string; versions: readonly string[] }

export type UpdateBadgeSummary = {
  tools: readonly UpdateBadgeTool[]
  updates: number
  /** A run that failed, or left steps for a person. */
  attention: boolean
}

export function runNeedsPerson({ run }: UpdateNoticeTool): boolean {
  return run?.outcome === 'failed' || run?.outcome === 'action-required'
}

/** One entry per tool, however many hosts have it. */
export function updateBadgeSummary(
  hosts: readonly (readonly UpdateNoticeTool[])[]
): UpdateBadgeSummary {
  const byId = new Map<string, { id: string; name: string; versions: string[] }>()
  const all = hosts.flat()
  for (const tool of all) {
    const entry = byId.get(tool.id) ?? { id: tool.id, name: tool.name, versions: [] }
    if (!entry.versions.includes(tool.installed)) {
      entry.versions.push(tool.installed)
    }
    byId.set(tool.id, entry)
  }
  return {
    tools: [...byId.values()],
    updates: all.filter((tool) => tool.updateAvailable).length,
    attention: all.some(runNeedsPerson)
  }
}
