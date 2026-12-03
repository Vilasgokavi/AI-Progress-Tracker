import { resolveSupabaseConfig } from './supabase-config.mjs'

export async function claimAiRequest(request, env) {
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return 401
  const { url, key } = resolveSupabaseConfig(env)
  if (!url || !key) return 503

  try {
    const response = await fetch(new URL('/rest/v1/rpc/claim_weekly_review', url), {
      method: 'POST',
      headers: {
        authorization,
        apikey: key,
        'Content-Type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(8000),
    })
    if (response.status === 401 || response.status === 403) return 401
    if (response.status === 404 && (await response.json())?.code === 'PGRST202') return 424
    if (!response.ok) return 503
    return (await response.json()) === true ? 200 : 429
  } catch {
    return 503
  }
}
