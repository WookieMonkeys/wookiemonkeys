import styles from './page.module.css'
import FilmGrain from '@/components/FilmGrain'
import LogoReveal from '@/components/LogoReveal'
import MarqueeBar from '@/components/MarqueeBar'
import PullTabs from '@/components/PullTabs'

export default function Home() {
  return (
    <main className={styles.main}>
      <LogoReveal />
      <section className={styles.hero}>
        <PullTabs />
      </section>
      <MarqueeBar />
      <FilmGrain />
    </main>
  )
}
