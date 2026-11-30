import { weeklyReview } from '../server/weekly-review.mjs'
import { resolveSupabaseConfig } from '../server/supabase-config.mjs'

async function authorize(request) {
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return 401
  const { url, key } = resolveSupabaseConfig(process.env)
  if (!url || !key) return 503

  try {
    const response = await fetch(
      new URL('/rest/v1/rpc/claim_weekly_review', url),
      {
        method: 'POST',
        headers: {
          authorization,
          apikey: key,
          'Content-Type': 'application/json',
        },
        body: '{}',
        signal: AbortSignal.timeout(8000),
      },
    )
    if (response.status === 401 || response.status === 403) return 401
    if (!response.ok) return 503
    return (await response.json()) === true ? 200 : 429
  } catch {
    return 503
  }
}

export default {
  fetch(request) {
    return weeklyReview(request, process.env, authorize)
  },
}
