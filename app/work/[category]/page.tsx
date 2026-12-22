import Link from 'next/link'

const ITEMS: Record<string, string> = {
  'commercial': 'COMMERCIAL',
  'portrait-projects': 'PORTRAIT PROJECTS',
  'lifestyle': 'LIFESTYLE',
  'street': 'STREET',
  'about': 'ABOUT',
  'travel': 'TRAVEL',
  'motion': 'MOTION',
  'photo-series': 'PHOTO SERIES',
}

export function generateStaticParams() {
  return Object.keys(ITEMS).map(category => ({ category }))
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>
}) {
  const { category } = await params
  const title = ITEMS[category] ?? category.toUpperCase().replace(/-/g, ' ')

  if (category === 'about') {
    return (
      <main style={{
        minHeight: '100vh',
        padding: '96px 44px 64px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '28px',
      }}>
        <Link href="/" style={{
          position: 'fixed',
          top: '32px',
          left: '44px',
          fontFamily: 'var(--font-inter)',
          fontSize: '0.6rem',
          letterSpacing: '0.18em',
          fontWeight: 300,
          opacity: 0.55,
          textTransform: 'uppercase',
        }}>
          ← Back
        </Link>

        <p style={{
          fontFamily: 'var(--font-inter)',
          fontSize: '0.65rem',
          letterSpacing: '0.22em',
          fontWeight: 300,
          opacity: 0.4,
        }}>
          ABOUT ME????
        </p>

        <div style={{
          width: 'min(100%, 720px)',
          aspectRatio: '16 / 9',
        }}>
          <iframe
            src="https://tenor.com/embed/15559185"
            title="Wouldnt You Like To Know Weather Boy GIF"
            loading="lazy"
            allowFullScreen
            style={{
              width: '100%',
              height: '100%',
              border: 0,
            }}
          />
        </div>
      </main>
    )
  }

  return (
    <main style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '2rem',
    }}>
      <p style={{
        fontFamily: 'var(--font-inter)',
        fontSize: '0.65rem',
        letterSpacing: '0.22em',
        fontWeight: 300,
        opacity: 0.4,
      }}>
        {title}
      </p>
      <Link href="/" style={{
        fontFamily: 'var(--font-inter)',
        fontSize: '0.6rem',
        letterSpacing: '0.18em',
        fontWeight: 300,
        opacity: 0.55,
        textTransform: 'uppercase',
      }}>
        ← Back
      </Link>
    </main>
  )
}
