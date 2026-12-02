import { supabase } from '@/lib/supabase'

/** fetch() that sends the signed-in user's Supabase access token. */
export async function authFetch(url: string, options: RequestInit = {}) {
  const { data: { session } } = await supabase.auth.getSession()
  return fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
  })
}
