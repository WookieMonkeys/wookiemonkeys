import Matter from 'matter-js'
import { JOINTS, PARTS, SPRITE, type JointDef, type PartId } from './parts'
import type { ToolId } from './tools'

const { Bodies, Body, Bounds, Composite, Constraint, Engine, Events, Query } = Matter

export interface GameCallbacks {
  onAward(points: number): void
  onHangChange(hanging: boolean): void
}

export interface BuddyGame {
  setTool(tool: ToolId): void
  hang(): void
  unhook(): void
  destroy(): void
}

const STEP_MS = 1000 / 60
// Height in CSS pixels, at the bottom of the canvas, that the tool tray covers.
const FLOOR_INSET = 96
const WALL_THICKNESS = 400
const BUDDY_LABEL = 'buddy'
// Bodies that share a negative group never collide with each other.
const BUDDY_GROUP = -1

const MAX_BALLS = 30
const BALL_LIFE_STEPS = 360
const PITCH_EVERY_STEPS = 8
const MAX_FIRECRACKERS = 6
const FUSE_STEPS = 75
const MIN_SCORING_SPEED = 5
// Distance, in photo pixels, that the ring stretches from its peg before the buddy comes off.
const UNHOOK_STRETCH = 14
// The head and the strap are denser than the plush parts, which use 0.001.
const DENSITY: Partial<Record<PartId, number>> = { head: 0.0012, strap: 0.003 }
const SCORE_COOLDOWN_STEPS = 10

interface Vec {
  x: number
  y: number
}

interface PartSprite {
  canvas: HTMLCanvasElement
  // Offset of the sprite's top-left corner from the body centre, in photo pixels.
  dx: number
  dy: number
}

interface Extra {
  body: Matter.Body
  kind: 'ball' | 'firecracker'
  born: number
}

interface Glove {
  from: Vec
  to: Vec
  side: number
  t: number
  landed: boolean
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  gravity: number
}

interface FloatingText {
  x: number
  y: number
  text: string
  life: number
}

interface Flash {
  x: number
  y: number
  radius: number
  life: number
}

function cutSprites(img: HTMLImageElement): Map<PartId, PartSprite> {
  const sprites = new Map<PartId, PartSprite>()
  for (const part of PARTS) {
    const xs = part.polygon.map((p) => p[0])
    const ys = part.polygon.map((p) => p[1])
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(...xs) - minX
    canvas.height = Math.max(...ys) - minY
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas is not available')
    ctx.translate(-minX, -minY)
    ctx.beginPath()
    part.polygon.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(img, 0, 0, SPRITE.width, SPRITE.height)
    sprites.set(part.id, { canvas, dx: minX - part.shape.x, dy: minY - part.shape.y })
  }
  return sprites
}

function rotate(v: Vec, angle: number): Vec {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}

export function createBuddyGame(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  callbacks: GameCallbacks,
): BuddyGame {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is not available')
  const ctx: CanvasRenderingContext2D = context

  const engine = Engine.create({ positionIterations: 8, velocityIterations: 6, constraintIterations: 4 })
  const world = engine.world
  const sprites = cutSprites(img)

  let width = 0
  let height = 0
  let dpr = 1
  let scale = 1
  let floorY = 0
  let anchor: Vec = { x: 0, y: 0 }

  let buddy: Matter.Composite | null = null
  let hangConstraint: Matter.Constraint | null = null
  // Offset from the strap centre to the key ring, with the strap at angle 0.
  let ringOffset: Vec = { x: 0, y: 0 }
  const parts = new Map<PartId, Matter.Body>()
  let joints: { def: JointDef; parent: Matter.Body; child: Matter.Body }[] = []

  let extras: Extra[] = []
  let gloves: Glove[] = []
  let particles: Particle[] = []
  let texts: FloatingText[] = []
  let flashes: Flash[] = []
  const lastScored = new Map<number, number>()

  let tool: ToolId = 'hand'
  const pointer = { x: 0, y: 0, down: false }
  let grab: Matter.Constraint | null = null
  let lastPitch = -PITCH_EVERY_STEPS

  let frame = 0
  let fg = '#ffffff'
  let fontFamily = 'sans-serif'

  // ── World ────────────────────────────────────────────────────────────────

  function toWorld(px: number, py: number): Vec {
    return {
      x: anchor.x + (px - SPRITE.ring.x) * scale,
      y: anchor.y + (py - SPRITE.ring.y) * scale,
    }
  }

  function requirePart(id: PartId): Matter.Body {
    const body = parts.get(id)
    if (!body) throw new Error(`buddy part ${id} is missing`)
    return body
  }

  function buildBuddy() {
    endGrab()
    if (buddy) Composite.remove(world, buddy, true)
    parts.clear()
    const composite = Composite.create()

    for (const part of PARTS) {
      const centre = toWorld(part.shape.x, part.shape.y)
      const options: Matter.IChamferableBodyDefinition = {
        label: BUDDY_LABEL,
        collisionFilter: { group: BUDDY_GROUP },
        friction: 0.6,
        frictionAir: 0.012,
        restitution: 0.25,
        density: DENSITY[part.id] ?? 0.001,
      }
      const body =
        part.shape.kind === 'circle'
          ? Bodies.circle(centre.x, centre.y, part.shape.r * scale, options)
          : Bodies.rectangle(centre.x, centre.y, part.shape.w * scale, part.shape.h * scale, {
              ...options,
              chamfer: { radius: 14 * scale },
            })
      parts.set(part.id, body)
      Composite.add(composite, body)
    }

    joints = JOINTS.map((def) => {
      const parent = requirePart(def.parent)
      const child = requirePart(def.child)
      const at = toWorld(def.x, def.y)
      Composite.add(
        composite,
        Constraint.create({
          bodyA: parent,
          bodyB: child,
          pointA: { x: at.x - parent.position.x, y: at.y - parent.position.y },
          pointB: { x: at.x - child.position.x, y: at.y - child.position.y },
          length: 0,
          stiffness: 0.9,
          damping: 0.1,
        }),
      )
      return { def, parent, child }
    })

    const strap = requirePart('strap')
    ringOffset = { x: anchor.x - strap.position.x, y: anchor.y - strap.position.y }
    hangConstraint = Constraint.create({
      pointA: { x: anchor.x, y: anchor.y },
      bodyB: strap,
      pointB: { ...ringOffset },
      length: 0,
      stiffness: 0.4,
      damping: 0.05,
    })
    Composite.add(composite, hangConstraint)

    buddy = composite
    Composite.add(world, composite)
    callbacks.onHangChange(true)
  }

  function unhook() {
    if (!buddy || !hangConstraint) return
    Composite.remove(buddy, hangConstraint)
    hangConstraint = null
    callbacks.onHangChange(false)
  }

  function layout() {
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    width = rect.width
    height = rect.height
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)

    floorY = height - FLOOR_INSET
    scale = Math.min((floorY * 0.66) / SPRITE.height, (width * 0.62) / SPRITE.width)
    scale = Math.max(0.2, Math.min(0.9, scale))
    anchor = { x: width / 2, y: 60 * scale + 28 }

    Composite.clear(world, false)
    buddy = null
    hangConstraint = null
    grab = null
    extras = []
    gloves = []
    lastScored.clear()

    const wall = { isStatic: true, label: 'wall' }
    const t = WALL_THICKNESS
    Composite.add(world, [
      Bodies.rectangle(width / 2, floorY + t / 2, width + 2 * t, t, wall),
      Bodies.rectangle(width / 2, -t / 2, width + 2 * t, t, wall),
      Bodies.rectangle(-t / 2, height / 2, t, height + 2 * t, wall),
      Bodies.rectangle(width + t / 2, height / 2, t, height + 2 * t, wall),
    ])
    buildBuddy()
  }

  function movingBodies(): Matter.Body[] {
    return [...parts.values(), ...extras.map((e) => e.body)]
  }

  function removeExtra(extra: Extra) {
    Composite.remove(world, extra.body)
    lastScored.delete(extra.body.id)
  }

  // ── Score ────────────────────────────────────────────────────────────────

  function award(points: number, x: number, y: number) {
    if (points <= 0) return
    callbacks.onAward(points)
    texts.push({ x, y, text: `+${points}`, life: 50 })
    if (points >= 12) burst(x, y, 8, ['#ffd24a', '#ffffff'], 5, 0.15)
  }

  function burst(x: number, y: number, count: number, colors: string[], speed: number, gravity: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const v = speed * (0.4 + Math.random() * 0.8)
      const life = 22 + Math.random() * 20
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        life,
        maxLife: life,
        size: 2 + Math.random() * 3,
        color: colors[i % colors.length],
        gravity,
      })
    }
  }

  Events.on(engine, 'collisionStart', (event) => {
    for (const pair of event.pairs) {
      const aIsBuddy = pair.bodyA.label === BUDDY_LABEL
      const bIsBuddy = pair.bodyB.label === BUDDY_LABEL
      if (aIsBuddy === bIsBuddy) continue
      const part = aIsBuddy ? pair.bodyA : pair.bodyB
      const other = aIsBuddy ? pair.bodyB : pair.bodyA
      const speed = Math.hypot(part.velocity.x - other.velocity.x, part.velocity.y - other.velocity.y)
      if (speed < MIN_SCORING_SPEED) continue
      if (frame - (lastScored.get(part.id) ?? -SCORE_COOLDOWN_STEPS) < SCORE_COOLDOWN_STEPS) continue
      lastScored.set(part.id, frame)
      // A thrown object is worth more than a wall or the floor.
      award(Math.round(speed * (other.isStatic ? 0.5 : 1)), part.position.x, part.position.y)
    }
  })

  // ── Tools ────────────────────────────────────────────────────────────────

  function startGrab() {
    const candidates = [...parts.values()].reverse().concat(extras.map((e) => e.body))
    const hit = Query.point(candidates, pointer)[0]
    if (!hit) return
    grab = Constraint.create({
      pointA: { x: pointer.x, y: pointer.y },
      bodyB: hit,
      pointB: { x: pointer.x - hit.position.x, y: pointer.y - hit.position.y },
      length: 0,
      stiffness: 0.12,
      damping: 0.08,
    })
    Composite.add(world, grab)
  }

  function endGrab() {
    if (!grab) return
    Composite.remove(world, grab)
    grab = null
  }

  // Returns -1 when the pointer is left of the buddy and 1 when it is right.
  function pointerSide(): number {
    return pointer.x < requirePart('torso').position.x ? -1 : 1
  }

  function pitch() {
    lastPitch = frame
    const r = Math.max(8, 24 * scale)
    const side = pointerSide()
    const start = {
      x: side < 0 ? r + 2 : width - r - 2,
      y: Math.max(r + 2, Math.min(floorY - r - 2, pointer.y + height * 0.12)),
    }
    const dx = pointer.x - start.x
    const dy = pointer.y - start.y
    const dist = Math.hypot(dx, dy) || 1
    const speed = 26 + 10 * scale
    const ball = Bodies.circle(start.x, start.y, r, {
      label: 'ball',
      restitution: 0.55,
      friction: 0.3,
      frictionAir: 0.002,
      density: 0.004,
    })
    Body.setVelocity(ball, { x: (dx / dist) * speed, y: (dy / dist) * speed - 1.5 })
    Body.setAngularVelocity(ball, -side * 0.3)
    Composite.add(world, ball)
    extras.push({ body: ball, kind: 'ball', born: frame })

    const balls = extras.filter((e) => e.kind === 'ball')
    if (balls.length > MAX_BALLS) {
      removeExtra(balls[0])
      extras = extras.filter((e) => e !== balls[0])
    }
  }

  function punch() {
    const side = pointerSide()
    const to = { x: pointer.x, y: pointer.y }
    gloves.push({ from: { x: to.x + side * 240, y: to.y + 30 }, to, side, t: 0, landed: false })
  }

  function landPunch(glove: Glove) {
    const reach = 45 * scale + 20
    const area = {
      min: { x: glove.to.x - reach, y: glove.to.y - reach },
      max: { x: glove.to.x + reach, y: glove.to.y + reach },
    }
    let hits = 0
    for (const part of parts.values()) {
      if (!Bounds.overlaps(part.bounds, area)) continue
      hits++
      Body.setVelocity(part, { x: part.velocity.x - glove.side * 22, y: part.velocity.y - 8 })
    }
    if (hits > 0) {
      award(8 + 6 * hits, glove.to.x, glove.to.y - 20)
      burst(glove.to.x, glove.to.y, 10, ['#ffffff', '#ffd24a'], 6, 0.1)
    }
  }

  function dropFirecracker() {
    if (extras.filter((e) => e.kind === 'firecracker').length >= MAX_FIRECRACKERS) return
    const body = Bodies.rectangle(pointer.x, pointer.y, 14, 34, {
      label: 'firecracker',
      restitution: 0.3,
      friction: 0.5,
      frictionAir: 0.01,
      density: 0.002,
      chamfer: { radius: 3 },
    })
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.2)
    Composite.add(world, body)
    extras.push({ body, kind: 'firecracker', born: frame })
  }

  function explode(source: Matter.Body) {
    const at = { x: source.position.x, y: source.position.y }
    const radius = 330 * scale + 120
    let hits = 0
    for (const body of movingBodies()) {
      if (body === source) continue
      const dx = body.position.x - at.x
      const dy = body.position.y - at.y
      const dist = Math.hypot(dx, dy) || 1
      if (dist >= radius) continue
      const falloff = 1 - dist / radius
      const power = 34 * falloff
      Body.setVelocity(body, {
        x: body.velocity.x + (dx / dist) * power,
        y: body.velocity.y + (dy / dist) * power - 4 * falloff,
      })
      Body.setAngularVelocity(body, body.angularVelocity + (Math.random() - 0.5) * 0.4)
      if (body.label === BUDDY_LABEL) hits++
    }
    flashes.push({ x: at.x, y: at.y, radius: radius * 0.6, life: 10 })
    burst(at.x, at.y, 40, ['#ff7a1a', '#ffd24a', '#ffffff', '#d0342c'], 11, 0.25)
    if (hits > 0) award(15 + 12 * hits, at.x, at.y - 24)
  }

  function blow() {
    const radius = 520 * scale + 150
    for (const body of movingBodies()) {
      const dx = body.position.x - pointer.x
      const dy = body.position.y - pointer.y
      const dist = Math.hypot(dx, dy) || 1
      if (dist >= radius) continue
      const push = 1.1 * (1 - dist / radius)
      Body.setVelocity(body, {
        x: body.velocity.x + (dx / dist) * push,
        y: body.velocity.y + (dy / dist) * push,
      })
    }
    for (let i = 0; i < 2; i++) {
      const angle = Math.random() * Math.PI * 2
      particles.push({
        x: pointer.x + Math.cos(angle) * 18,
        y: pointer.y + Math.sin(angle) * 18,
        vx: Math.cos(angle) * 13,
        vy: Math.sin(angle) * 13,
        life: 22,
        maxLife: 22,
        size: 2,
        color: fg,
        gravity: 0,
      })
    }
  }

  // ── Pointer ──────────────────────────────────────────────────────────────

  function movePointer(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect()
    pointer.x = event.clientX - rect.left
    pointer.y = event.clientY - rect.top
  }

  function onPointerDown(event: PointerEvent) {
    canvas.setPointerCapture(event.pointerId)
    movePointer(event)
    pointer.down = true
    if (tool === 'hand') startGrab()
    else if (tool === 'baseball') pitch()
    else if (tool === 'glove') punch()
    else if (tool === 'firecracker') dropFirecracker()
  }

  function onPointerMove(event: PointerEvent) {
    movePointer(event)
    if (grab) {
      grab.pointA.x = pointer.x
      grab.pointA.y = pointer.y
    }
  }

  function onPointerUp() {
    pointer.down = false
    endGrab()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)

  // ── Step ─────────────────────────────────────────────────────────────────

  // Turns each limb back to its rest angle. Matter.js joints have no angle limit of their own.
  function applyJointSprings() {
    for (const { def, parent, child } of joints) {
      const angle = child.angle - parent.angle
      const spin = child.angularVelocity - parent.angularVelocity
      let correction = -angle * def.spring - spin * 0.03
      if (Math.abs(angle) > def.limit) correction -= (angle - Math.sign(angle) * def.limit) * 0.25
      Body.setAngularVelocity(child, child.angularVelocity + correction)
    }
  }

  function step() {
    frame++
    applyJointSprings()

    if (pointer.down && tool === 'fan') blow()
    if (pointer.down && tool === 'baseball' && frame - lastPitch >= PITCH_EVERY_STEPS) pitch()

    for (const glove of gloves) {
      glove.t += 0.16
      if (glove.t >= 1 && !glove.landed) {
        glove.landed = true
        landPunch(glove)
      }
    }
    gloves = gloves.filter((g) => g.t < 2)

    extras = extras.filter((extra) => {
      const age = frame - extra.born
      if (extra.kind === 'firecracker' && age >= FUSE_STEPS) {
        explode(extra.body)
        removeExtra(extra)
        return false
      }
      if (extra.kind === 'ball' && age >= BALL_LIFE_STEPS) {
        removeExtra(extra)
        return false
      }
      return true
    })

    Engine.update(engine, STEP_MS)

    if (hangConstraint) {
      const strap = requirePart('strap')
      const ring = rotate(ringOffset, strap.angle)
      const stretch = Math.hypot(strap.position.x + ring.x - anchor.x, strap.position.y + ring.y - anchor.y)
      if (stretch > UNHOOK_STRETCH * scale + 4) unhook()
    }

    for (const p of particles) {
      p.x += p.vx
      p.y += p.vy
      p.vy += p.gravity
      p.life--
    }
    particles = particles.filter((p) => p.life > 0)
    for (const t of texts) {
      t.y -= 0.8
      t.life--
    }
    texts = texts.filter((t) => t.life > 0)
    for (const f of flashes) f.life--
    flashes = flashes.filter((f) => f.life > 0)
  }

  // ── Draw ─────────────────────────────────────────────────────────────────

  function readTheme() {
    fg = getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#ffffff'
    fontFamily = getComputedStyle(document.body).fontFamily || 'sans-serif'
  }

  function drawRoom() {
    ctx.strokeStyle = fg
    ctx.fillStyle = fg
    ctx.lineWidth = 1
    ctx.globalAlpha = 0.18
    ctx.beginPath()
    ctx.moveTo(0, floorY)
    ctx.lineTo(width, floorY)
    ctx.stroke()

    // The peg that the key ring hangs on.
    const pegY = anchor.y - 46 * scale
    ctx.globalAlpha = 0.3
    ctx.beginPath()
    ctx.moveTo(anchor.x, 0)
    ctx.lineTo(anchor.x, pegY)
    ctx.stroke()
    ctx.globalAlpha = 0.7
    ctx.beginPath()
    ctx.arc(anchor.x, pegY, 3.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  function drawBuddy() {
    for (const part of PARTS) {
      const body = parts.get(part.id)
      const sprite = sprites.get(part.id)
      if (!body || !sprite) continue
      ctx.save()
      ctx.translate(body.position.x, body.position.y)
      ctx.rotate(body.angle)
      ctx.drawImage(
        sprite.canvas,
        sprite.dx * scale,
        sprite.dy * scale,
        sprite.canvas.width * scale,
        sprite.canvas.height * scale,
      )
      ctx.restore()
    }
  }

  function drawBall(body: Matter.Body) {
    const r = body.circleRadius ?? 10
    ctx.save()
    ctx.translate(body.position.x, body.position.y)
    ctx.rotate(body.angle)
    ctx.fillStyle = '#f4f1e8'
    ctx.strokeStyle = '#8a8578'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = '#c8322b'
    ctx.lineWidth = Math.max(1, r * 0.12)
    ctx.beginPath()
    ctx.arc(-r * 1.1, 0, r * 0.9, -0.75, 0.75)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(r * 1.1, 0, r * 0.9, Math.PI - 0.75, Math.PI + 0.75)
    ctx.stroke()
    ctx.restore()
  }

  function drawFirecracker(extra: Extra) {
    const body = extra.body
    ctx.save()
    ctx.translate(body.position.x, body.position.y)
    ctx.rotate(body.angle)
    ctx.fillStyle = '#d0342c'
    ctx.fillRect(-7, -17, 14, 34)
    ctx.fillStyle = '#ffd24a'
    ctx.fillRect(-7, -4, 14, 5)
    const burnt = (frame - extra.born) / FUSE_STEPS
    const fuse = 12 * (1 - burnt)
    ctx.strokeStyle = '#8a8578'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(0, -17)
    ctx.lineTo(0, -17 - fuse)
    ctx.stroke()
    ctx.fillStyle = frame % 4 < 2 ? '#ffd24a' : '#ff7a1a'
    ctx.beginPath()
    ctx.arc(0, -17 - fuse, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  function drawGlove(glove: Glove) {
    const out = glove.t <= 1
    const k = out ? 1 - Math.pow(1 - glove.t, 3) : 2 - glove.t
    const x = glove.from.x + (glove.to.x - glove.from.x) * k
    const y = glove.from.y + (glove.to.y - glove.from.y) * k
    const r = 30 * scale + 14
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = '#f4f1e8'
    ctx.fillRect(glove.side > 0 ? r * 0.7 : -r * 1.4, -r * 0.55, r * 0.7, r * 1.1)
    ctx.fillStyle = '#d0342c'
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(glove.side * r * 0.25, -r * 0.8, r * 0.42, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  function drawEffects() {
    for (const f of flashes) {
      ctx.globalAlpha = (f.life / 10) * 0.6
      ctx.fillStyle = '#fff3c4'
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.radius * (1.2 - f.life / 10), 0, Math.PI * 2)
      ctx.fill()
    }
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife)
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.font = `400 15px ${fontFamily}`
    ctx.textAlign = 'center'
    ctx.fillStyle = fg
    for (const t of texts) {
      ctx.globalAlpha = Math.min(1, t.life / 20)
      ctx.fillText(t.text, t.x, t.y)
    }
    ctx.globalAlpha = 1
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    drawRoom()
    drawBuddy()
    for (const extra of extras) {
      if (extra.kind === 'ball') drawBall(extra.body)
      else drawFirecracker(extra)
    }
    for (const glove of gloves) drawGlove(glove)
    drawEffects()
  }

  // ── Loop ─────────────────────────────────────────────────────────────────

  let raf = 0
  let last = performance.now()
  let owed = 0

  function loop(now: number) {
    // A tab that was in the background owes at most 100 ms of simulation.
    owed += Math.min(now - last, 100)
    last = now
    while (owed >= STEP_MS) {
      step()
      owed -= STEP_MS
    }
    if (frame % 30 === 0) readTheme()
    draw()
    raf = requestAnimationFrame(loop)
  }

  let resizeTimer: ReturnType<typeof setTimeout> | undefined
  const observer = new ResizeObserver(() => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(layout, 120)
  })

  readTheme()
  layout()
  observer.observe(canvas)
  raf = requestAnimationFrame(loop)

  return {
    setTool(next) {
      tool = next
      endGrab()
    },
    hang: buildBuddy,
    unhook,
    destroy() {
      cancelAnimationFrame(raf)
      clearTimeout(resizeTimer)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      Events.off(engine, 'collisionStart')
      Engine.clear(engine)
    },
  }
}
