function isBrowserKey(key) {
  if (key.startsWith('sb_publishable_')) return true
  const parts = key.split('.')
  if (parts.length !== 3) return false
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
    return claims?.role === 'anon'
  } catch {
    return false
  }
}

export function resolveSupabaseConfig(env) {
  const options = [
    [env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY],
    [env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY],
    [env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY],
    [env.SUPABASE_URL, env.SUPABASE_ANON_KEY],
    [env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY],
  ]
  for (const [rawUrl, rawKey] of options) {
    const url = rawUrl?.trim()
    const key = rawKey?.trim()
    if (!url || url.includes('YOUR_PROJECT') || !key || !isBrowserKey(key))
      continue
    try {
      const parsed = new URL(url)
      if (
        ['http:', 'https:'].includes(parsed.protocol) &&
        !parsed.username && !parsed.password && !parsed.search && !parsed.hash
      )
        return { url, key }
    } catch {}
  }
  return { url: '', key: '' }
}
