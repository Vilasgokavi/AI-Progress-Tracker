import { createHash, timingSafeEqual } from 'node:crypto'
import { geminiEndpoint } from '../server/gemini.mjs'
import { weeklyReview } from '../server/weekly-review.mjs'

const expires = 1796322715890
const digest = Buffer.from('2db4a5468917a187e1a712da6eadf92bfd1f49d2c94024189e1e56948ac94452', 'hex')

export default {
  async fetch(request) {
    const challenge = request.headers.get('x-progressflow-probe') ?? ''
    if (request.method !== 'POST' || Date.now() > expires || challenge.length !== 64 ||
        !timingSafeEqual(digest, createHash('sha256').update(challenge).digest()))
      return new Response(null, { status: 404 })
    const key = process.env.GEMINI_API_KEY?.trim()
    const reply = (value) => Response.json(value, { headers: { 'Cache-Control': 'no-store' } })
    if (!key) return reply({ configured: false })

    const google = await fetch(geminiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Reply with the word ready.' }] }],
        generationConfig: { maxOutputTokens: 128, thinkingConfig: { thinkingLevel: 'MINIMAL' } },
      }),
      signal: AbortSignal.timeout(12_000),
    })
    const value = await google.json()
    const result = { google: google.status, code: value.error?.status }
    if (!google.ok) {
      const reason = value.error?.details?.find((detail) => detail.reason)?.reason
      const quota = value.error?.details?.some((detail) => detail['@type']?.endsWith('QuotaFailure'))
      return reply({ ...result, reason, quota: Boolean(quota) })
    }
    const fixture = { completed: 1, total: 2 }
    const review = await weeklyReview(new Request(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current: fixture, previous: fixture, days: [fixture], routines: [] }),
    }), process.env, async () => 200)
    return reply({ ...result, review: review.status })
  },
}
