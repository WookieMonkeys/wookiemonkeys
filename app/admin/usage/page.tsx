'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { isAdminUser } from '@/lib/admin-auth'
import { authFetch } from '@/lib/auth-fetch'
import type { DailySeries, Meter, UsageReport } from '@/lib/cloudflare-usage'
import styles from './usage.module.css'

const num = new Intl.NumberFormat('en-US')

function formatCount(n: number) {
  if (n >= 1_000_000 && n % 1_000_000 === 0) return `${n / 1_000_000} million`
  return num.format(Math.round(n))
}

function formatBytes(n: number) {
  if (n === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log10(n) / 3))
  const v = n / 10 ** (3 * i)
  return `${v >= 100 ? Math.round(v) : Number(v.toPrecision(3))} ${units[i]}`
}

function formatPct(p: number) {
  if (p > 0 && p < 0.01) return 'under 0.01%'
  return `${Number(p.toFixed(2))}%`
}

function formatDay(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function formatAgo(iso: string, now: number) {
  const min = Math.round((now - Date.parse(iso)) / 60000)
  if (min < 1) return 'just now'
  if (min === 1) return '1 minute ago'
  if (min < 60) return `${min} minutes ago`
  return new Date(iso).toLocaleString()
}

const pctOf = (m: Meter) => (m.used / m.allowance) * 100

function MeterCard({ meter }: { meter: Meter }) {
  const pct = pctOf(meter)
  const level = pct >= 80 ? styles.bad : pct >= 50 ? styles.warn : ''
  const fmt = meter.unit === 'bytes' ? formatBytes : formatCount
  return (
    <article className={styles.card}>
      <p className={styles.label}>{meter.label}</p>
      <p className={styles.big}>{fmt(meter.used)}</p>
      <p className={styles.muted}>of {fmt(meter.allowance)}</p>
      <div className={`${styles.meter} ${level}`} role="img" aria-label={`${formatPct(pct)} of the free allowance used`}>
        <div className={styles.meterFill} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <p className={styles.pctRow}>
        <span className={level}>{formatPct(pct)} used</span>
        <span className={styles.muted}>{meter.window}</span>
      </p>
      <p className={styles.detail}>{meter.detail}</p>
    </article>
  )
}

// Series shades: the page's foreground at falling strengths.
const SHADES = [0.9, 0.55, 0.32, 0.18, 0.1]

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

function StackedBars({ series, label }: { series: DailySeries; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const height = 180
  const left = 44
  const top = 10
  const bottom = 20
  const totals = series.days.map((d) => series.keys.reduce((s, k) => s + d.values[k], 0))
  const rawMax = Math.max(1, ...totals)
  const step = 10 ** Math.floor(Math.log10(rawMax))
  const yMax = Math.ceil(rawMax / step) * step
  const plotW = Math.max(0, width - left)
  const band = series.days.length ? plotW / series.days.length : 0
  const barW = Math.max(1, band * 0.7)
  const y = (v: number) => top + (height - bottom - top) * (1 - v / yMax)
  const ticks = [0, yMax / 2, yMax]
  const labelEvery = Math.max(1, Math.ceil(series.days.length / Math.max(2, Math.floor(plotW / 64))))
  const shown = active ?? totals.length - 1
  const day = series.days[shown]

  return (
    <div className={styles.chartBox}>
      <div className={styles.legend}>
        {series.keys.map((k, i) => (
          <span key={k}><i style={{ opacity: SHADES[i % SHADES.length] }} />{k}</span>
        ))}
      </div>
      <div ref={ref} className={styles.chart} onPointerLeave={() => setActive(null)}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={label}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width} y1={y(t)} y2={y(t)} className={styles.grid} />
                <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" className={styles.tick}>
                  {t >= 1000 ? `${t / 1000}k` : t}
                </text>
              </g>
            ))}
            {series.days.map((d, i) => {
              let acc = 0
              const x = left + i * band + (band - barW) / 2
              return (
                <g key={d.date} opacity={active === null || active === i ? 1 : 0.45}>
                  {series.keys.map((k, ki) => {
                    const v = d.values[k]
                    const y0 = y(acc)
                    acc += v
                    return v > 0 ? (
                      <rect key={k} x={x} width={barW} y={y(acc)} height={Math.max(0, y0 - y(acc))}
                        fill="currentColor" fillOpacity={SHADES[ki % SHADES.length]} />
                    ) : null
                  })}
                  {i % labelEvery === 0 && (
                    <text x={left + i * band + band / 2} y={height - 4} textAnchor="middle" className={styles.tick}>
                      {formatDay(d.date)}
                    </text>
                  )}
                  <rect x={left + i * band} width={band} y={0} height={height - bottom} fill="transparent"
                    onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} />
                </g>
              )
            })}
          </svg>
        )}
      </div>
      {day && (
        <p className={styles.readout}>
          <span>{formatDay(day.date)}: {num.format(totals[shown])}</span>
          {series.keys.filter((k) => day.values[k] > 0).map((k) => (
            <span key={k} className={styles.muted}>{k} {num.format(day.values[k])}</span>
          ))}
        </p>
      )}
    </div>
  )
}

export default function UsagePage() {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [report, setReport] = useState<UsageReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      setAuthReady(true)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null))
    const tick = setInterval(() => setNow(Date.now()), 30_000)
    return () => { subscription.unsubscribe(); clearInterval(tick) }
  }, [])

  const isOwner = isAdminUser(user)

  const load = useCallback(async (refresh: boolean) => {
    setLoading(true)
    setError(null)
    try {
      const res = await authFetch(`/api/admin/cloudflare-usage${refresh ? '?refresh=1' : ''}`)
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      setReport(body as UsageReport)
      setNow(Date.now())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isOwner) void load(false)
  }, [isOwner, load])

  if (!authReady) return <main className={styles.page} />

  if (!isOwner) {
    return (
      <main className={styles.page}>
        <div className={styles.gate}>
          <p className={styles.label}>admin only</p>
          <Link className={styles.btn} href="/admin">sign in</Link>
        </div>
      </main>
    )
  }

  const top = report?.meters.reduce((a, b) => (pctOf(b) > pctOf(a) ? b : a))

  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.head}>
          <div className={styles.headRow}>
            <Link className={styles.back} href="/admin">← admin</Link>
            <button className={styles.btn} onClick={() => load(true)} disabled={loading}>
              {loading ? 'loading…' : 'refresh'}
            </button>
          </div>
          <p className={styles.label}>cloudflare usage</p>
          <h1 className={styles.title}>free tier</h1>
          {top && (
            <p className={styles.lede}>
              the busiest limit is {top.label}, at {formatPct(pctOf(top))} of its free allowance.
              data sent out of r2 is free, so streaming songs never adds a transfer charge.
            </p>
          )}
          {report && (
            <p className={styles.muted}>
              {formatDay(report.range.start)} to {formatDay(report.range.end)} (utc) · updated {formatAgo(report.generatedAt, now)} · all workers and buckets on the account
            </p>
          )}
        </header>

        {error && <p className={styles.error}>{error}</p>}
        {!report && !error && <p className={styles.muted}>loading usage from cloudflare…</p>}

        {report && (
          <>
            <section className={styles.cards} aria-label="usage against free allowances">
              {report.meters.map((m) => <MeterCard key={m.key} meter={m} />)}
            </section>

            <section className={styles.section}>
              <p className={styles.label}>what streaming costs</p>
              <ul className={styles.notes}>
                <li>data sent from r2 to listeners is free, however many songs they play.</li>
                <li>each play makes one or a few r2 reads. 10 million free reads a month covers well over a million plays.</li>
                <li>each stardust visit lists the song folder once. 1 million free a month is about 33,000 visits a day.</li>
                <li>on the free plan, workers stop answering after 100,000 requests in a day across all of them. they are not billed.</li>
              </ul>
            </section>

            <section className={styles.section}>
              <p className={styles.label}>worker requests per day</p>
              <StackedBars series={report.workersDaily} label="worker requests per day, stacked by worker" />
            </section>

            <section className={styles.section}>
              <p className={styles.label}>r2 requests per day</p>
              <StackedBars series={report.r2Daily} label="r2 requests per day, stacked by bucket" />
            </section>

            <section className={styles.section}>
              <p className={styles.label}>by bucket, last 30 days</p>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr><th>bucket</th><th>class a</th><th>class b</th><th>data sent</th><th>stored</th><th>files</th></tr>
                  </thead>
                  <tbody>
                    {report.buckets.map((b) => (
                      <tr key={b.bucket}>
                        <td>{b.bucket}</td>
                        <td>{num.format(b.classA)}</td>
                        <td>{num.format(b.classB)}</td>
                        <td>{formatBytes(b.bytesOut)}</td>
                        <td>{formatBytes(b.bytesStored)}</td>
                        <td>{num.format(b.objects)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  )
}
