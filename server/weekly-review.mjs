const geminiEndpoint =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent'
const unavailable = 'Gemini is temporarily unavailable. Try again in a moment.'

function json(value, status = 200, headers) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  })
}

function validCount(count) {
  return (
    Number.isSafeInteger(count?.total) &&
    Number.isSafeInteger(count?.completed) &&
    count.completed >= 0 &&
    count.completed <= count.total
  )
}

function reviewInput(input) {
  if (
    !validCount(input?.current) ||
    input.current.total === 0 ||
    !validCount(input.previous) ||
    !Array.isArray(input.days) ||
    input.days.length < 1 ||
    input.days.length > 7 ||
    !input.days.every(validCount) ||
    !Array.isArray(input.routines) ||
    input.routines.length > 30 ||
    !input.routines.every(
      (count) =>
        validCount(count) &&
        count.total > 0 &&
        count.total <= input.days.length,
    )
  )
    return null

  if (
    input.days.reduce((sum, day) => sum + day.total, 0) !==
      input.current.total ||
    input.days.reduce((sum, day) => sum + day.completed, 0) !==
      input.current.completed
  )
    return null

  const counts = ({ completed, total }) => ({ completed, total })
  return {
    current: counts(input.current),
    previous: counts(input.previous),
    days: input.days.map(counts),
    routines: input.routines.map((count, index) => ({
      task: index + 1,
      ...counts(count),
    })),
  }
}

function parseReview(text, routineCount) {
  const value = JSON.parse(text)
  const summary = typeof value?.summary === 'string' ? value.summary.trim() : ''
  const suggestion =
    typeof value?.suggestion === 'string' ? value.suggestion.trim() : ''
  const focusTask = value?.focusTask
  if (
    !summary ||
    summary.length > 300 ||
    !suggestion ||
    suggestion.length > 240 ||
    !Number.isInteger(focusTask) ||
    focusTask < 0 ||
    focusTask > routineCount
  )
    throw new Error('Invalid review')
  return { summary, suggestion, focusTask }
}

export async function weeklyReview(request, env, authorize) {
  if (request.method !== 'POST')
    return json({ error: 'Use POST to generate a review.' }, 405, {
      Allow: 'POST',
    })
  const origin = request.headers.get('Origin')
  if (origin && origin !== new URL(request.url).origin)
    return json({ error: 'Open ProgressFlow to generate a review.' }, 403)
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json')
    return json({ error: 'Review data must be JSON.' }, 415)

  const key = env?.GEMINI_API_KEY?.trim()
  if (!key)
    return json(
      {
        error: 'AI reviews are unavailable on this deployment.',
      },
      503,
    )

  let input
  try {
    const raw = await request.text()
    if (raw.length > 4096)
      return json({ error: 'Review data is too large.' }, 413)
    input = reviewInput(JSON.parse(raw))
  } catch {
    return json({ error: 'The review data could not be read.' }, 400)
  }
  if (!input) return json({ error: 'The review data is incomplete.' }, 400)

  const status = await authorize(request)
  if (status !== 200) {
    const error =
      status === 401
        ? 'Log in to ProgressFlow to generate a review.'
        : status === 429
          ? 'Wait a minute before generating another review.'
          : unavailable
    return json({ error }, status)
  }

  try {
    const response = await fetch(geminiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: [
                'Write a concise progress review from the supplied counts. Each count has completed and scheduled (total) tasks.',
                'Days run from Monday through today. The previous period covers the same weekdays. A total of zero means no tasks were scheduled.',
                'Summarize one visible pattern without quoting statistics or guessing why tasks were missed. Give one practical adjustment to try next week.',
                'Use focusTask for one routinely missed task number, or 0 when no routine is a useful focus. Refer to it as "that routine" in the prose.',
                'Write in plain English. Keep the summary under 300 characters and the suggestion under 240 characters.',
              ].join(' '),
            },
          ],
        },
        contents: [{ parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: {
          maxOutputTokens: 512,
          thinkingConfig: { thinkingLevel: 'MINIMAL' },
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              suggestion: { type: 'string' },
              focusTask: {
                type: 'integer',
                minimum: 0,
                maximum: input.routines.length,
              },
            },
            required: ['summary', 'suggestion', 'focusTask'],
          },
        },
      }),
    })
    if (response.status === 429)
      return json(
        {
          error:
            'Your Gemini project reached its usage limit. Try again later.',
        },
        429,
      )
    if (response.status === 401 || response.status === 403)
      return json(
        {
          error:
            'Gemini rejected the request. Check the API key and project access in Google AI Studio.',
        },
        502,
      )
    if (!response.ok) return json({ error: unavailable }, 502)

    const value = await response.json()
    const candidate = value.candidates?.[0]
    if (candidate?.finishReason !== 'STOP')
      return json({ error: unavailable }, 502)
    const text = candidate.content?.parts
      ?.filter((part) => !part.thought)
      .map((part) => part.text)
      .join('')
    return json(parseReview(text, input.routines.length))
  } catch {
    return json({ error: unavailable }, 502)
  }
}
