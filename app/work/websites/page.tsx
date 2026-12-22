import type { Metadata } from 'next'
import Link from 'next/link'
import FilmGrain from '@/components/FilmGrain'
import styles from './websites.module.css'

export const metadata: Metadata = {
  title: 'Websites | Wookie Monkeys',
  description: 'Websites built by Wookie Monkeys.',
}

interface Site {
  name: string
  about: string
  href: string
  // Text shown in the address bar of the preview frame.
  domain: string
  // A 1440 x 900 screenshot of the site in public/websites.
  image: string
}

const SITES: Site[] = [
  {
    name: 'Elissa Mentesana',
    about: 'A portfolio with a work index, an about page, and a polaroid mode.',
    href: 'https://elissamentesana.com/',
    domain: 'elissamentesana.com',
    image: '/websites/elissamentesana.webp',
  },
  {
    name: 'Come And Find Us',
    about: 'A retro desktop with a tour map, a media player, and a slot machine.',
    href: 'https://www.comeandfindus.com',
    domain: 'comeandfindus.com',
    image: '/websites/comeandfindus.webp',
  },
]

export default function WebsitesPage() {
  return (
    <main className={styles.page}>
      <Link href="/" className={styles.back}>
        Back
      </Link>

      <h1 className={styles.heading}>Websites</h1>

      <ol className={styles.list}>
        {SITES.map((site, i) => (
          <li key={site.href} className={styles.site}>
            <div className={styles.text}>
              <span className={styles.number}>{String(i + 1).padStart(2, '0')}</span>
              <h2 className={styles.name}>{site.name}</h2>
              <p className={styles.about}>{site.about}</p>
              <a href={site.href} target="_blank" rel="noopener noreferrer" className={styles.visit}>
                Visit site
              </a>
            </div>

            <a
              href={site.href}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.frame}
              aria-label={`Open ${site.name} in a new tab`}
            >
              <span className={styles.bar}>
                <span className={styles.dots} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className={styles.address}>{site.domain}</span>
              </span>
              <span className={styles.shot}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={site.image} alt={`Screenshot of ${site.name}`} width={1440} height={900} loading="lazy" />
              </span>
            </a>
          </li>
        ))}
      </ol>

      <FilmGrain />
    </main>
  )
}
