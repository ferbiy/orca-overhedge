/** Opens the closed turn that hides a jump's message; false when none does. */
export function foldedItemOpener(
  foldedTurnOf: (itemId: string) => string | undefined,
  expandTurn: (turnKey: string) => void
): (itemId: string) => boolean {
  return (itemId) => {
    const turnKey = foldedTurnOf(itemId)
    if (turnKey === undefined) {
      return false
    }
    expandTurn(turnKey)
    return true
  }
}
