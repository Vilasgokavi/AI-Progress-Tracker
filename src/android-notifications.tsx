import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Bell } from 'lucide-react'
import {
  readAndroidNotificationStatus,
  sendToAndroid,
  subscribeAndroidNotificationStatus,
} from './android-workspace'
import { dailyProgressForDates } from './daily-progress'
import { useCurrentDay } from './daily-tracker'
import { iso } from './model'
import { useStore } from './store'

function useNotificationStatus() {
  return useSyncExternalStore(subscribeAndroidNotificationStatus, readAndroidNotificationStatus)
}

export function AndroidNotificationsPreference() {
  const status = useNotificationStatus()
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
  const enabled = status?.enabled && status.allowed
  const [copy, setCopy] = useState<{ day: string; lines: NoticeCopy }>()
  const requestDay = useRef('')
  const checklist = useMemo(() => {
    if (!enabled || !owner) return
    const progress = dailyProgressForDates(data, [day], day).get(day)!
    return {
      total: progress.total,
      completed: progress.completed,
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
    if (!status || !ready) return
    if (!owner) {
      sendToAndroid({ action: 'notifications-clear' })
      return
    }
    if (!checklist || !syncedToday || loading || problem) return
    sendToAndroid({
      action: 'notifications-sync', owner, day, ...checklist,
      copy: copy?.day === day ? copy.lines : undefined,
    })
  }, [checklist, copy, day, syncedToday, loading, owner, problem, ready, status])

  return null
}
