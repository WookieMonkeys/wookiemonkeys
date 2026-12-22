// The buddy is one photo cut into seven pieces. Every coordinate in this file is
// in pixels of that photo (public/buddy/buddy.webp, 413 x 919).

export type PartId = 'strap' | 'head' | 'torso' | 'armL' | 'armR' | 'legL' | 'legR'

type Point = [number, number]

export type PartShape =
  | { kind: 'circle'; x: number; y: number; r: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number }

export interface PartDef {
  id: PartId
  // The region of the photo that this piece shows.
  polygon: Point[]
  // The collision shape. Its centre is the centre of the physics body.
  shape: PartShape
}

export interface JointDef {
  parent: PartId
  child: PartId
  x: number
  y: number
  // How strongly the child turns back to its rest angle, per step.
  spring: number
  // The largest angle, in radians, that the child holds away from its parent.
  limit: number
}

export const SPRITE = {
  src: '/buddy/buddy.webp',
  width: 413,
  height: 919,
  // Centre of the key ring. The buddy hangs from this point.
  ring: { x: 210, y: 62 },
}

// Listed in draw order: the head is drawn last, over the top of the torso and the end of the strap.
export const PARTS: PartDef[] = [
  {
    id: 'legL',
    polygon: [[40, 780], [211, 780], [211, 919], [40, 919]],
    shape: { kind: 'rect', x: 140, y: 862, w: 110, h: 104 },
  },
  {
    id: 'legR',
    polygon: [[211, 780], [375, 780], [375, 919], [211, 919]],
    shape: { kind: 'rect', x: 282, y: 862, w: 110, h: 104 },
  },
  {
    id: 'armL',
    polygon: [[0, 600], [95, 600], [95, 726], [0, 726]],
    shape: { kind: 'rect', x: 40, y: 672, w: 76, h: 56 },
  },
  {
    id: 'armR',
    polygon: [[322, 600], [413, 600], [413, 726], [322, 726]],
    shape: { kind: 'rect', x: 374, y: 672, w: 76, h: 56 },
  },
  {
    id: 'torso',
    polygon: [
      [75, 560], [340, 560], [348, 625], [348, 722], [374, 730],
      [374, 818], [40, 818], [40, 730], [66, 722], [66, 625],
    ],
    shape: { kind: 'rect', x: 212, y: 705, w: 268, h: 200 },
  },
  {
    // The key ring and the strap. A long lever on the head itself makes the hang joint unstable,
    // so the strap is a body of its own.
    id: 'strap',
    polygon: [[140, 0], [280, 0], [280, 150], [238, 150], [238, 312], [184, 312], [184, 150], [140, 150]],
    shape: { kind: 'rect', x: 210, y: 180, w: 44, h: 250 },
  },
  {
    id: 'head',
    polygon: [
      [0, 160], [184, 160], [184, 296], [238, 296], [238, 160], [413, 160], [413, 540], [372, 590], [340, 612], [322, 650], [282, 690],
      [215, 710], [148, 690], [104, 650], [88, 612], [45, 590], [0, 540],
    ],
    shape: { kind: 'circle', x: 212, y: 478, r: 172 },
  },
]

export const JOINTS: JointDef[] = [
  { parent: 'head', child: 'strap', x: 210, y: 298, spring: 0.05, limit: 0.6 },
  { parent: 'head', child: 'torso', x: 212, y: 640, spring: 0.06, limit: 0.5 },
  { parent: 'torso', child: 'armL', x: 72, y: 666, spring: 0.03, limit: 1.3 },
  { parent: 'torso', child: 'armR', x: 348, y: 666, spring: 0.03, limit: 1.3 },
  { parent: 'torso', child: 'legL', x: 140, y: 808, spring: 0.04, limit: 0.9 },
  { parent: 'torso', child: 'legR', x: 282, y: 808, spring: 0.04, limit: 0.9 },
]
