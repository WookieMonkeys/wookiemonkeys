import { requireAdmin } from '@/lib/admin-auth'
import {
  CLOUDFLARE_ACCOUNT_ID, buildReport, fetchRawUsage, last30Days, type UsageReport,
} from '@/lib/cloudflare-usage'

export const dynamic = 'force-dynamic'

// Cloudflare's analytics lag a few minutes, so reuse a report for 10 minutes.
// The cache lives in this Worker isolate's memory only.
const CACHE_MS = 10 * 60 * 1000
let cached: { at: number; report: UsageReport } | null = null

export async function GET(req: Request) {
  const denied = await requireAdmin(req)
  if (denied) return denied

  const token = process.env.CLOUDFLARE_API_TOKEN
  if (!token) {
    return reply({ error: 'CLOUDFLARE_API_TOKEN is not set. Add it as a Worker secret.' }, 500)
  }

  const refresh = new URL(req.url).searchParams.has('refresh')
  if (!refresh && cached && Date.now() - cached.at < CACHE_MS) return reply(cached.report)

  try {
    const now = new Date()
    const range = last30Days(now)
    const raw = await fetchRawUsage(token, CLOUDFLARE_ACCOUNT_ID, range)
    const report = buildReport(raw, range, now.toISOString())
    cached = { at: Date.now(), report }
    return reply(report)
  } catch (err) {
    return reply({ error: err instanceof Error ? err.message : String(err) }, 502)
  }
}

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}
