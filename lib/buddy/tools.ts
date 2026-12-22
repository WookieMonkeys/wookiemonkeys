export type ToolId = 'hand' | 'baseball' | 'glove' | 'fan' | 'firecracker'

export interface ToolDef {
  id: ToolId
  label: string
  hint: string
  // Total points at which the tool unlocks.
  unlockAt: number
}

export const TOOLS: ToolDef[] = [
  { id: 'hand', label: 'Hand', hint: 'Drag to grab and throw', unlockAt: 0 },
  { id: 'baseball', label: 'Baseballs', hint: 'Hold to pitch', unlockAt: 0 },
  { id: 'glove', label: 'Glove', hint: 'Click to punch', unlockAt: 150 },
  { id: 'fan', label: 'Fan', hint: 'Hold to blow', unlockAt: 400 },
  { id: 'firecracker', label: 'Firecracker', hint: 'Click to drop one', unlockAt: 900 },
]

export function isUnlocked(tool: ToolDef, points: number): boolean {
  return points >= tool.unlockAt
}
