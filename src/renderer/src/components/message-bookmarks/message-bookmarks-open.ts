import { create } from 'zustand'

export const useMessageBookmarksOpen = create<{ open: boolean }>()(() => ({ open: false }))

export function openMessageBookmarks(): void {
  useMessageBookmarksOpen.setState({ open: true })
}

export function closeMessageBookmarks(): void {
  useMessageBookmarksOpen.setState({ open: false })
}
