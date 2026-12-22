export type ToolId = 'hand' | 'glove' | 'firecracker'

export interface ToolDef {
  id: ToolId
  label: string
  hint: string
  // Total points at which the tool unlocks.
  unlockAt: number
}

export const TOOLS: ToolDef[] = [
  { id: 'hand', label: 'Hand', hint: 'Drag to grab and throw', unlockAt: 0 },
  { id: 'glove', label: 'Glove', hint: 'Click to punch', unlockAt: 0 },
  { id: 'firecracker', label: 'Firecracker', hint: 'Click to drop one', unlockAt: 300 },
]

export function isUnlocked(tool: ToolDef, points: number): boolean {
  return points >= tool.unlockAt
}
