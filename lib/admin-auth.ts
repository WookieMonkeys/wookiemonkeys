import { createClient, type User } from '@supabase/supabase-js'

// The site owner's numeric GitHub account ID (github.com/WookieMonkeys).
// Supabase copies it from GitHub at sign-in, and users cannot change it.
// Do not check user_metadata: signed-in users can edit their own metadata.
export const ADMIN_GITHUB_ID = '23297056'

/** True when the user signed in with the owner's GitHub account. */
export function isAdminUser(user: User | null | undefined): boolean {
  const github = user?.identities?.find((i) => i.provider === 'github')
  if (!github) return false
  const data = github.identity_data ?? {}
  const githubId = data.provider_id ?? data.sub ?? github.id
  return githubId != null && String(githubId) === ADMIN_GITHUB_ID
}

/**
 * Checks the request's Supabase access token with Supabase itself.
 * Returns a 401 response to send back, or null when the caller is the owner.
 */
export async function requireAdmin(req: Request): Promise<Response | null> {
  const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return unauthorized()

  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
  const { data, error } = await client.auth.getUser(token)
  if (error || !isAdminUser(data.user)) return unauthorized()
  return null
}

function unauthorized() {
  return Response.json({ error: 'Unauthorized' }, { status: 401 })
}
