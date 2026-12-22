'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import styles from './PullTabs.module.css'

interface Tab {
  label: string
  href: string
}

const LEFT: Tab[] = [
  { label: 'About', href: '/work/about' },
  { label: 'Resume', href: '/work/resume' },
  { label: 'Websites', href: '/work/websites' },
  { label: 'Buddy', href: '/buddy' },
]

const RIGHT: Tab[] = [
  { label: 'Music', href: 'https://open.spotify.com/artist/2wMknlekLTOb4vRWn61NO5' },
  { label: 'Photos', href: 'https://www.instagram.com/wookiemonkeys/' },
  { label: 'Vinyl', href: '/vinyl' },
  { label: 'Bass', href: '/work/bass' },
]

function TabLink({ tab, index }: { tab: Tab; index: number }) {
  const style = { '--i': index } as CSSProperties
  const content = (
    <>
      <span className={styles.label}>{tab.label}</span>
      <span className={styles.hole} aria-hidden="true" />
    </>
  )
  if (tab.href.startsWith('http')) {
    return (
      <a href={tab.href} target="_blank" rel="noopener noreferrer" className={styles.tab} style={style}>
        {content}
      </a>
    )
  }
  return (
    <Link href={tab.href} className={styles.tab} style={style}>
      {content}
    </Link>
  )
}

// The home page menu: paper tabs that stick out of the left and right edges of the screen.
export default function PullTabs() {
  const [ready, setReady] = useState(false)

  // The tabs slide in when the intro animation ends.
  useEffect(() => {
    if ((window as typeof window & { __wmIntroDone?: boolean }).__wmIntroDone) setReady(true)
    const onIntroDone = () => setReady(true)
    window.addEventListener('wm-intro-done', onIntroDone)
    return () => window.removeEventListener('wm-intro-done', onIntroDone)
  }, [])

  return (
    <nav aria-label="Site sections" className={ready ? styles.ready : styles.waiting}>
      <ul className={`${styles.column} ${styles.left}`}>
        {LEFT.map((tab, i) => (
          <li key={tab.label}>
            <TabLink tab={tab} index={i} />
          </li>
        ))}
      </ul>
      <ul className={`${styles.column} ${styles.right}`}>
        {RIGHT.map((tab, i) => (
          <li key={tab.label}>
            <TabLink tab={tab} index={i} />
          </li>
        ))}
      </ul>
    </nav>
  )
}
