import { createHash, timingSafeEqual } from 'node:crypto'
import { geminiModels, requestGemini } from '../server/gemini.mjs'
import { weeklyReview } from '../server/weekly-review.mjs'

const expires = 1796366059037
const digest = Buffer.from('b676539e621a7dc9c585dbbace5b4ae6fddc94ed3a9678fa0dec160b3748d209', 'hex')

export default {
  async fetch(request) {
    const challenge = request.headers.get('x-progressflow-probe') ?? ''
    if (request.method !== 'POST' || Date.now() > expires || challenge.length !== 64 ||
        !timingSafeEqual(digest, createHash('sha256').update(challenge).digest()))
      return new Response(null, { status: 404 })
    const key = process.env.GEMINI_API_KEY?.trim()
    const reply = (value) => Response.json(value, { headers: { 'Cache-Control': 'no-store' } })
    if (!key) return reply({ configured: false })

    const models = await Promise.all(geminiModels.map(async (model) => {
      try {
        const google = await requestGemini(model, key, {
          contents: [{ parts: [{ text: 'Reply with the word ready.' }] }],
          generationConfig: { maxOutputTokens: 128, thinkingConfig: { thinkingLevel: 'MINIMAL' } },
        })
        const value = await google.json()
        return {
          model, google: google.status, code: value.error?.status,
          reason: value.error?.details?.find((detail) => detail.reason)?.reason,
        }
      } catch {
        return { model, network: false }
      }
    }))
    if (!models.some((model) => model.google === 200)) return reply({ models })
    const fixture = { completed: 1, total: 2 }
    const review = await weeklyReview(new Request(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current: fixture, previous: fixture, days: [fixture], routines: [] }),
    }), process.env, async () => 200)
    return reply({ models, review: review.status, fixtureResult: review.ok ? await review.json() : undefined })
  },
}
