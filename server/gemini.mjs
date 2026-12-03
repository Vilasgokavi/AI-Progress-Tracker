export const geminiModels = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']

export function requestGemini(model, key, body) {
  return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
}

export async function generateGemini(key, body) {
  let response
  for (const model of geminiModels) {
    try {
      response = await requestGemini(model, key, body)
    } catch {
      continue
    }
    if (response.ok || ![404, 429, 500, 502, 503, 504].includes(response.status)) return response
  }
  return response
}

export async function geminiError(response) {
  const status = response?.status
  const error = await response?.json().catch(() => null)
  const reason = error?.error?.details?.find((detail) => detail.reason)?.reason
  if (status === 401 || status === 403 || reason?.startsWith('API_KEY'))
    return { error: 'Gemini rejected the API key or its restrictions. Check the key in Google AI Studio.', status: 502 }
  if (status === 429)
    return { error: 'Gemini reached the project’s usage limit. Try again later.', status: 429 }
  if (status === 400 || status === 404)
    return { error: 'Gemini rejected the request or model access. Check the project in Google AI Studio.', status: 502 }
  return { error: 'Gemini is temporarily unavailable. Try again in a moment.', status: 503 }
}
