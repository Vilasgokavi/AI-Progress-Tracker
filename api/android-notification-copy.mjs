import { claimAiRequest } from '../server/claim-ai-request.mjs'
import { geminiEndpoint } from '../server/gemini.mjs'

const fields = ['complete', 'rest', 'pending']
const prompt = [
  'Write three short, supportive Android notification endings for a daily checklist app.',
  'For complete, celebrate finishing. For rest, encourage taking a break. For pending, suggest a small next step.',
  'Each line must be at most 95 characters, in plain English, and contain no statistics, facts, names or URLs.',
  'Write encouragement only. The app already provides the checklist status and remaining counts.',
].join(' ')

function json(value, status = 200, headers) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  })
}

export default {
  async fetch(request) {
    if (request.method !== 'POST')
      return json({ error: 'Use POST.' }, 405, { Allow: 'POST' })
    const origin = request.headers.get('Origin')
    if (origin && origin !== new URL(request.url).origin)
      return json({ error: 'Open ProgressFlow to request notification copy.' }, 403)
    const key = process.env.GEMINI_API_KEY?.trim()
    if (!key) return json({ error: 'AI wording is unavailable.' }, 503)
    const status = await claimAiRequest(request, process.env)
    if (status !== 200) return json({ error: 'AI wording is unavailable.' }, status)

    try {
      const response = await fetch(geminiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            maxOutputTokens: 256,
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
            responseMimeType: 'application/json',
            responseJsonSchema: {
              type: 'object',
              properties: Object.fromEntries(fields.map((field) => [field, { type: 'string' }])),
              required: fields,
            },
          },
        }),
      })
      if (!response.ok) throw new Error('Gemini unavailable')
      const value = await response.json()
      const candidate = value.candidates?.[0]
      if (candidate?.finishReason !== 'STOP') throw new Error('Incomplete response')
      const text = candidate.content?.parts
        ?.filter((part) => !part.thought)
        .map((part) => part.text)
        .join('')
      const parsed = JSON.parse(text)
      const lines = fields.map((field) => {
        const line = typeof parsed?.[field] === 'string' ? parsed[field].trim() : ''
        if (!line || line.length > 95 || /[\d%\r\n]|https?:|www\./i.test(line))
          throw new Error('Invalid notification copy')
        return [field, line]
      })
      return json(Object.fromEntries(lines))
    } catch {
      return json({ error: 'AI wording is unavailable.' }, 502)
    }
  },
}
