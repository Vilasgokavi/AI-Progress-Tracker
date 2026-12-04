import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Bell } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  readAndroidNotificationStatus,
  sendToAndroid,
  subscribeAndroidNotificationStatus,
} from './android-workspace'
import { dailyProgressForDates } from './daily-progress'
import { useCurrentDay } from './daily-tracker'
import { daysFrom, iso } from './model'
import { useStore } from './store'
import { Button } from './ui'

function useNotificationStatus() {
  return useSyncExternalStore(subscribeAndroidNotificationStatus, readAndroidNotificationStatus)
}

export function AndroidNotificationsPreference() {
  const status = useNotificationStatus()
  const [startedAt, setStartedAt] = useState(0)
  const [timeout, setTimeoutReached] = useState(false)
  const result = status?.testResult
  const reply = result && startedAt && result.receivedAt >= startedAt ? result : undefined
  useEffect(() => {
    if (!startedAt || reply) return
    const timer = window.setTimeout(() => setTimeoutReached(true), 4500)
    return () => window.clearTimeout(timer)
  }, [reply, startedAt])
  if (!status) return null
  return (
    <div className="settings-row">
      <Bell size={20} aria-hidden="true" />
      <div>
        <strong>Android notifications</strong>
        <span>Checklist completions, rest days, and evening reminders.</span>
        {status.enabled && !status.allowed && (
          <button type="button" className="text-link" onClick={() => sendToAndroid({ action: 'notification-settings' })}>
            Open Android settings
          </button>
        )}
        {status.enabled && status.allowed && status.supportsTest && (
          <>
            {status.nextReminderAt > 0 && (
              <span>Next reminder around {new Date(status.nextReminderAt).toLocaleString()}.</span>
            )}
            <div>
              <Button
                disabled={Boolean(startedAt && !reply && !timeout)}
                onClick={() => {
                  setTimeoutReached(!sendToAndroid({ action: 'notifications-test' }))
                  setStartedAt(Date.now())
                }}
              >
                Send test notification
              </Button>
            </div>
            {startedAt > 0 && (
              <span role="status">{reply
                ? reply.sent ? 'Test sent. Check your Android notification shade.' : 'Android blocked the test. Check app notification settings.'
                : timeout ? 'The phone did not confirm the test. Reopen the app and try again.'
                  : 'Sending test…'}</span>
            )}
          </>
        )}
        {!status.supportsTest && (
          <Link className="text-link" to="/download">Get the update for notification testing</Link>
        )}
      </div>
      <input
        type="checkbox"
        aria-label="Android notifications"
        checked={status.enabled}
        onChange={(event) => sendToAndroid({ action: 'notifications-toggle', enabled: event.target.checked })}
      />
    </div>
  )
}

type NoticeCopy = Record<'complete' | 'rest' | 'pending', string>
const copyKey = 'progressflow.android-notification-copy'

export function AndroidNotificationsSync() {
  const { data, session, ready, loading, problem, recovery, lastSync } = useStore()
  const status = useNotificationStatus()
  const day = useCurrentDay()
  const syncedToday = Boolean(lastSync && iso(new Date(lastSync)) === day)
  const owner = recovery ? undefined : session?.user.id
  const connected = Boolean(status)
  const enabled = Boolean(status?.enabled && status.allowed)
  const [copy, setCopy] = useState<{ day: string; lines: NoticeCopy }>()
  const requestDay = useRef('')
  const checklist = useMemo(() => {
    if (!enabled || !owner) return
    const days = daysFrom(day, 8)
    const progress = dailyProgressForDates(data, days, days[days.length - 1])
    const current = progress.get(day)!
    return {
      total: current.total,
      completed: current.completed,
      trackingDays: days.slice(1).filter((date) => (progress.get(date)?.total ?? 0) > 0),
      restDays: data.daily_rest_days.filter((entry) => entry.day >= day).map((entry) => entry.day),
    }
  }, [data, day, enabled, owner])
  const token = session?.access_token

  useEffect(() => {
    if (!enabled || !owner || !token || requestDay.current === day) return
    requestDay.current = day
    try {
      const cached = JSON.parse(localStorage.getItem(copyKey) ?? 'null')
      if (cached?.day === day && cached.lines) {
        setCopy(cached)
        return
      }
    } catch {}
    void fetch('/api/android-notification-copy', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
    }).then(async (response) => {
      if (!response.ok) return
      const next = { day, lines: await response.json() as NoticeCopy }
      setCopy(next)
      try { localStorage.setItem(copyKey, JSON.stringify(next)) } catch {}
    }).catch(() => {})
  }, [day, enabled, owner, token])

  useEffect(() => {
    if (!connected || !ready) return
    if (!owner) {
      sendToAndroid({ action: 'notifications-clear' })
      return
    }
    if (!checklist || !syncedToday || loading || problem) return
    sendToAndroid({
      action: 'notifications-sync', owner, day, ...checklist,
      copy: copy?.day === day ? copy.lines : undefined,
    })
  }, [checklist, connected, copy, day, syncedToday, loading, owner, problem, ready])

  return null
}
