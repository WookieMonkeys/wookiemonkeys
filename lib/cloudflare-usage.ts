// Cloudflare free-tier usage for the account that hosts this site.
// Reads Cloudflare's GraphQL Analytics API with a token that has only
// "Account Analytics: Read" permission (CLOUDFLARE_API_TOKEN).

export const CLOUDFLARE_ACCOUNT_ID = 'e20e994514ddae9e1881a7ce94a33019'

// Free allowances, checked against Cloudflare's pricing pages on 2026-12-01:
// https://developers.cloudflare.com/r2/pricing/
// https://developers.cloudflare.com/workers/platform/pricing/
export const ALLOWANCES = {
  r2ClassA: 1_000_000, // requests per month
  r2ClassB: 10_000_000, // requests per month
  r2StorageBytes: 10_000_000_000, // 10 GB-month
  workersRequestsPerDay: 100_000, // all Workers together, Free plan
}

// Operation classes from https://developers.cloudflare.com/r2/pricing/
const CLASS_A = new Set([
  'ListBuckets', 'PutBucket', 'ListObjects', 'PutObject', 'CopyObject',
  'CompleteMultipartUpload', 'CreateMultipartUpload', 'LifecycleStorageTierTransition',
  'ListMultipartUploads', 'UploadPart', 'UploadPartCopy', 'ListParts',
  'PutBucketEncryption', 'PutBucketCors', 'PutBucketLifecycleConfiguration',
])
const CLASS_B = new Set([
  'HeadBucket', 'HeadObject', 'GetObject', 'UsageSummary', 'GetBucketEncryption',
  'GetBucketLocation', 'GetBucketCors', 'GetBucketLifecycleConfiguration',
])

export function operationClass(operation: string): 'A' | 'B' | 'free' {
  if (CLASS_A.has(operation)) return 'A'
  if (CLASS_B.has(operation)) return 'B'
  return 'free'
}

export type RawUsage = {
  ops: { date: string; bucket: string; operation: string; requests: number; bytes: number }[]
  storage: { date: string; bucket: string; bytes: number; objects: number }[]
  workers: { date: string; worker: string; requests: number; errors: number }[]
}

export type Meter = {
  key: 'r2ClassB' | 'r2ClassA' | 'r2Storage' | 'workersRequests'
  label: string
  detail: string
  used: number
  allowance: number
  unit: 'requests' | 'bytes'
  window: string
}

export type DailySeries = { keys: string[]; days: { date: string; values: Record<string, number> }[] }

export type BucketRow = {
  bucket: string
  classA: number
  classB: number
  bytesOut: number
  bytesStored: number
  objects: number
}

export type UsageReport = {
  generatedAt: string
  range: { start: string; end: string }
  meters: Meter[]
  workersDaily: DailySeries
  r2Daily: DailySeries
  buckets: BucketRow[]
}

/** The last 30 UTC days, ending today. */
export function last30Days(now: Date): { start: string; end: string } {
  const end = now.toISOString().slice(0, 10)
  const start = new Date(Date.parse(end) - 29 * 86_400_000).toISOString().slice(0, 10)
  return { start, end }
}

function eachDay(start: string, end: string): string[] {
  const out: string[] = []
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10))
  }
  return out
}

function daily<T extends { date: string }>(
  rows: T[], range: { start: string; end: string }, key: (r: T) => string, value: (r: T) => number,
): DailySeries {
  const keys = Array.from(new Set(rows.map(key))).sort()
  const days = eachDay(range.start, range.end).map((date) => ({
    date,
    values: Object.fromEntries(keys.map((k) => [k, 0])) as Record<string, number>,
  }))
  const byDate = new Map(days.map((d) => [d.date, d]))
  for (const r of rows) {
    const day = byDate.get(r.date)
    if (day) day.values[key(r)] += value(r)
  }
  return { keys, days }
}

export function buildReport(raw: RawUsage, range: { start: string; end: string }, generatedAt: string): UsageReport {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  const classA = sum(raw.ops.filter((r) => operationClass(r.operation) === 'A').map((r) => r.requests))
  const classB = sum(raw.ops.filter((r) => operationClass(r.operation) === 'B').map((r) => r.requests))

  const latest = raw.storage.reduce((m, r) => (r.date > m ? r.date : m), '')
  const latestStorage = raw.storage.filter((r) => r.date === latest)
  const stored = sum(latestStorage.map((r) => r.bytes))

  const workersDaily = daily(raw.workers, range, (r) => r.worker, (r) => r.requests)
  const peak = workersDaily.days.reduce(
    (best, d) => {
      const total = sum(Object.values(d.values))
      return total > best.total ? { date: d.date, total } : best
    },
    { date: '', total: 0 },
  )

  const buckets = new Map<string, BucketRow>()
  const bucket = (name: string) => {
    let row = buckets.get(name)
    if (!row) {
      row = { bucket: name, classA: 0, classB: 0, bytesOut: 0, bytesStored: 0, objects: 0 }
      buckets.set(name, row)
    }
    return row
  }
  for (const r of raw.ops) {
    const row = bucket(r.bucket)
    const cls = operationClass(r.operation)
    if (cls === 'A') row.classA += r.requests
    if (cls === 'B') row.classB += r.requests
    row.bytesOut += r.bytes
  }
  for (const r of latestStorage) {
    const row = bucket(r.bucket)
    row.bytesStored = r.bytes
    row.objects = r.objects
  }

  return {
    generatedAt,
    range,
    meters: [
      { key: 'r2ClassB', label: 'r2 reads', detail: 'class b requests. each song play makes one or a few.', used: classB, allowance: ALLOWANCES.r2ClassB, unit: 'requests', window: 'last 30 days, free per month' },
      { key: 'r2ClassA', label: 'r2 list and upload', detail: 'class a requests. stardust lists its song folder on each visit.', used: classA, allowance: ALLOWANCES.r2ClassA, unit: 'requests', window: 'last 30 days, free per month' },
      { key: 'r2Storage', label: 'r2 storage', detail: 'everything stored across your buckets.', used: stored, allowance: ALLOWANCES.r2StorageBytes, unit: 'bytes', window: latest ? `as of ${latest}` : 'no data' },
      { key: 'workersRequests', label: 'worker requests', detail: 'all workers together, on the busiest day.', used: peak.total, allowance: ALLOWANCES.workersRequestsPerDay, unit: 'requests', window: peak.date ? `busiest day: ${peak.date}, free per day` : 'no data' },
    ],
    workersDaily,
    r2Daily: daily(raw.ops, range, (r) => r.bucket, (r) => r.requests),
    buckets: Array.from(buckets.values()).sort((a, b) => a.bucket.localeCompare(b.bucket)),
  }
}

const QUERY = `query Usage($account: string!, $start: Date!, $end: Date!, $startTime: Time!, $endTime: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      ops: r2OperationsAdaptiveGroups(limit: 10000, filter: { date_geq: $start, date_leq: $end }) {
        sum { requests responseObjectSize }
        dimensions { date bucketName actionType }
      }
      storage: r2StorageAdaptiveGroups(limit: 1000, filter: { date_geq: $start, date_leq: $end }) {
        max { payloadSize objectCount }
        dimensions { date bucketName }
      }
      workers: workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: $startTime, datetime_lt: $endTime }) {
        sum { requests errors }
        dimensions { date scriptName }
      }
    }
  }
}`

type GraphQLResponse = {
  data?: {
    viewer: {
      accounts: {
        ops: { sum: { requests: number; responseObjectSize: number }; dimensions: { date: string; bucketName: string; actionType: string } }[]
        storage: { max: { payloadSize: number; objectCount: number }; dimensions: { date: string; bucketName: string } }[]
        workers: { sum: { requests: number; errors: number }; dimensions: { date: string; scriptName: string } }[]
      }[]
    }
  }
  errors?: { message: string }[] | null
}

export async function fetchRawUsage(
  token: string, accountId: string, range: { start: string; end: string },
): Promise<RawUsage> {
  const endTime = new Date(Date.parse(range.end) + 86_400_000).toISOString()
  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: QUERY,
      variables: { account: accountId, start: range.start, end: range.end, startTime: `${range.start}T00:00:00Z`, endTime },
    }),
  })
  if (!res.ok) throw new Error(`Cloudflare analytics returned HTTP ${res.status}`)
  const body = (await res.json()) as GraphQLResponse
  if (body.errors?.length) throw new Error(`Cloudflare analytics: ${body.errors.map((e) => e.message).join('; ')}`)
  const account = body.data?.viewer.accounts[0]
  if (!account) throw new Error('Cloudflare analytics returned no data for this account. Check the token permissions.')

  return {
    ops: account.ops.map((g) => ({
      date: g.dimensions.date, bucket: g.dimensions.bucketName, operation: g.dimensions.actionType,
      requests: g.sum.requests, bytes: g.sum.responseObjectSize,
    })),
    storage: account.storage.map((g) => ({
      date: g.dimensions.date, bucket: g.dimensions.bucketName, bytes: g.max.payloadSize, objects: g.max.objectCount,
    })),
    workers: account.workers.map((g) => ({
      date: g.dimensions.date, worker: g.dimensions.scriptName, requests: g.sum.requests, errors: g.sum.errors,
    })),
  }
}
