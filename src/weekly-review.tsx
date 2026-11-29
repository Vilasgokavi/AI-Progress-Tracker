import { useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { dateLabel, type Data } from './model'
import { Button, Panel } from './ui'
import { weeklyReviewData } from './weekly-review-data'
import { useStore } from './store'

type Review = {
  summary: string
  suggestion: string
  focusTask: number
}

export function WeeklyReview({ data, date }: { data: Data; date: string }) {
  const { session, demo } = useStore()
  const input = weeklyReviewData(data, date)
  const payload = JSON.stringify(input.payload)
  const [review, setReview] = useState<
    (Review & { payload: string; week: string }) | undefined
  >()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const visibleReview =
    review?.payload === payload && review.week === input.current.start
      ? review
      : undefined
  const focusTitle = visibleReview
    ? input.localTitles[visibleReview.focusTask - 1]
    : undefined
  const period =
    input.current.start === input.current.end
      ? dateLabel(input.current.start)
      : dateLabel(input.current.start) + ' – ' + dateLabel(input.current.end)

  async function generate() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/weekly-review', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(!demo && session
            ? { Authorization: 'Bearer ' + session.access_token }
            : {}),
        },
        body: payload,
        signal: controller.signal,
      })
      const result = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok) {
        setError(
          typeof result.error === 'string'
            ? result.error
            : 'The review is unavailable. Try again in a moment.',
        )
        return
      }
      setReview({ ...result, payload, week: input.current.start })
    } catch {
      if (!controller.signal.aborted)
        setError(
          'Could not load the review. Check your connection and try again.',
        )
    } finally {
      request.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return (
    <Panel
      className="weekly-review print-hide"
      title="AI weekly review"
      subtitle={period}
      action={
        <Button
          icon={Sparkles}
          variant="primary"
          disabled={
            loading || visibleReview !== undefined || !input.current.total
          }
          onClick={generate}
        >
          {loading ? 'Generating review…' : 'Generate weekly review'}
        </Button>
      }
    >
      <p className="weekly-review-note">
        {input.current.total
          ? 'Gemini receives completion counts for this review. Task names stay on your device.'
          : 'Add a task in Daily Tracker to review this week.'}
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div aria-live="polite" aria-busy={loading}>
        {visibleReview && (
          <div className="weekly-review-result">
            <p>
              <strong>This week</strong> {input.current.completed} of{' '}
              {input.current.total} tasks completed ({input.current.percentage}
              %)
            </p>
            {input.previous.total > 0 && (
              <p>
                <strong>Last week, same weekdays</strong>{' '}
                {input.previous.completed} of {input.previous.total} tasks
                completed ({input.previous.percentage}%)
              </p>
            )}
            <p>{visibleReview.summary}</p>
            {focusTitle && (
              <p>
                <strong>Focus routine</strong> {focusTitle}
              </p>
            )}
            <p>
              <strong>Try next week</strong> {visibleReview.suggestion}
            </p>
          </div>
        )}
      </div>
    </Panel>
  )
}
