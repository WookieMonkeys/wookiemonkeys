'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { BuddyGame as Game } from '@/lib/buddy/game'
import { SPRITE } from '@/lib/buddy/parts'
import { TOOLS, isUnlocked, type ToolId } from '@/lib/buddy/tools'
import styles from './BuddyGame.module.css'

// Key under which the browser keeps the player's total points.
const POINTS_KEY = 'buddy.points'

function readSavedPoints(): number {
  try {
    const saved = Number(window.localStorage.getItem(POINTS_KEY))
    return Number.isFinite(saved) && saved > 0 ? Math.floor(saved) : 0
  } catch {
    return 0
  }
}

function savePoints(points: number) {
  try {
    window.localStorage.setItem(POINTS_KEY, String(points))
  } catch {
    // Private browsing can refuse storage. The game then keeps points for this visit only.
  }
}

export default function BuddyGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const [points, setPoints] = useState(0)
  const [pointsLoaded, setPointsLoaded] = useState(false)
  const [tool, setTool] = useState<ToolId>('hand')
  const [hanging, setHanging] = useState(true)
  const [confirmReset, setConfirmReset] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setPoints(readSavedPoints())
    setPointsLoaded(true)
  }, [])

  useEffect(() => {
    if (pointsLoaded) savePoints(points)
  }, [points, pointsLoaded])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false

    async function start(target: HTMLCanvasElement) {
      try {
        const img = new Image()
        img.src = SPRITE.src
        await img.decode()
        const { createBuddyGame } = await import('@/lib/buddy/game')
        if (cancelled) return
        gameRef.current = createBuddyGame(target, img, {
          onAward: (earned) => setPoints((total) => total + earned),
          onHangChange: setHanging,
        })
      } catch {
        if (!cancelled) setError('The game did not load. Reload the page to try again.')
      }
    }
    start(canvas)

    return () => {
      cancelled = true
      gameRef.current?.destroy()
      gameRef.current = null
    }
  }, [])

  useEffect(() => {
    gameRef.current?.setTool(tool)
  }, [tool])

  useEffect(() => {
    if (!confirmReset) return
    const timer = setTimeout(() => setConfirmReset(false), 3000)
    return () => clearTimeout(timer)
  }, [confirmReset])

  function resetPoints() {
    if (!confirmReset) {
      setConfirmReset(true)
      return
    }
    setConfirmReset(false)
    setPoints(0)
    setTool('hand')
  }

  const activeTool = TOOLS.find((t) => t.id === tool)

  return (
    <main className={styles.page}>
      <canvas ref={canvasRef} className={styles.canvas} aria-label="Buddy physics toy" />

      <Link href="/" className={styles.back}>
        Back
      </Link>

      <div className={styles.score}>
        <span className={styles.scoreValue}>{points}</span>
        <span className={styles.scoreLabel}>Points</span>
        <button type="button" className={styles.reset} onClick={resetPoints}>
          {confirmReset ? 'Click again to reset' : 'Reset'}
        </button>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.tray}>
        <p className={styles.hint}>{activeTool?.hint}</p>
        <div className={styles.tools}>
          {TOOLS.map((t) => {
            const unlocked = isUnlocked(t, points)
            return (
              <button
                key={t.id}
                type="button"
                disabled={!unlocked}
                aria-pressed={tool === t.id}
                className={`${styles.tool} ${tool === t.id ? styles.toolActive : ''}`}
                onClick={() => setTool(t.id)}
              >
                {t.label}
                {!unlocked && <span className={styles.lock}>{t.unlockAt} pts</span>}
              </button>
            )
          })}
          <button
            type="button"
            className={styles.tool}
            onClick={() => (hanging ? gameRef.current?.unhook() : gameRef.current?.hang())}
          >
            {hanging ? 'Unhook' : 'Hang up'}
          </button>
        </div>
      </div>
    </main>
  )
}
