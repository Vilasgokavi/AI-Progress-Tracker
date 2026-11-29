import { useEffect, useRef, useState } from 'react'
import { Clock3, Coffee, Pause, Play, RotateCcw, Zap } from 'lucide-react'
import {
  categories,
  dateLabel,
  dateOf,
  id,
  iso,
  today,
  type Focus,
} from './model'
import { useStore } from './store'
import { Button, Empty, PageTitle, Panel, Ring, Select } from './ui'

const modes: Record<Focus['kind'], number> = {
  Focus: 25,
  'Short break': 5,
  'Long break': 15,
}
type Timer = {
  kind: Focus['kind']
  category: string
  remaining: number
  end: number | null
  sessionId: string
}
const fresh = (kind: Focus['kind'] = 'Focus', category = 'Work'): Timer => ({
  kind,
  category,
  remaining: modes[kind] * 60,
  end: null,
  sessionId: id(),
})
function restore(key: string): Timer {
  try {
    const text = sessionStorage.getItem(key)
    return text ? (JSON.parse(text) as Timer) : fresh()
  } catch {
    return fresh()
  }
}
export function FocusPage() {
  const { data, demo, session, save, notify } = useStore()
  const key = 'progressflow.timer.' + (demo ? 'demo' : session?.user.id)
  const [timer, setTimer] = useState(() => restore(key))
  const [clock, setClock] = useState(Date.now)
  const [failed, setFailed] = useState(false)
  const saving = useRef(false)
  const remaining = timer.end
    ? Math.max(0, Math.ceil((timer.end - clock) / 1000))
    : timer.remaining
  const history = [...data.focus_sessions].sort((a, b) =>
    b.ended_at.localeCompare(a.ended_at),
  )
  const minutes = history
    .filter((s) => s.kind === 'Focus' && iso(dateOf(s.ended_at)) === today())
    .reduce((sum, s) => sum + s.minutes, 0)
  const totalSeconds = modes[timer.kind] * 60
  const text = [Math.floor(remaining / 60), remaining % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify(timer))
  }, [key, timer])
  useEffect(() => {
    if (!timer.end) return
    const update = () => setClock(Date.now())
    update()
    const interval = setInterval(update, 250)
    return () => clearInterval(interval)
  }, [timer.end])
  useEffect(() => {
    if (remaining !== 0 || !timer.end || failed || saving.current) return
    saving.current = true
    const record: Focus = {
      id: timer.sessionId,
      kind: timer.kind,
      category: timer.category,
      minutes: modes[timer.kind],
      ended_at: new Date(timer.end).toISOString(),
    }
    void save('focus_sessions', record).then((ok) => {
      saving.current = false
      if (ok) {
        setTimer(fresh(timer.kind, timer.category))
        notify(
          timer.kind === 'Focus' ? 'Focus session complete!' : 'Break complete',
        )
      } else setFailed(true)
    })
  }, [remaining, timer, save, notify, failed])
  function reset(kind = timer.kind) {
    if (saving.current) return
    setFailed(false)
    setTimer(fresh(kind, timer.category))
  }
  function startPause() {
    if (saving.current) return
    if (failed) {
      setFailed(false)
      return
    }
    const now = Date.now()
    if (timer.end) {
      setTimer({
        ...timer,
        remaining: Math.max(0, Math.ceil((timer.end - now) / 1000)),
        end:
          Math.max(0, Math.ceil((timer.end - now) / 1000)) === 0
            ? timer.end
            : null,
      })
    } else {
      setClock(now)
      setTimer({ ...timer, end: now + remaining * 1000 })
    }
  }
  return (
    <>
      <PageTitle
        title="Focus mode"
        description="Make time for the work that needs your full attention."
      />
      <div className="detail-grid focus-grid">
        <Panel className="timer-panel">
          <div className="segmented section-tabs">
            {(Object.keys(modes) as Focus['kind'][]).map((kind) => (
              <button
                key={kind}
                aria-pressed={timer.kind === kind}
                onClick={() => reset(kind)}
              >
                {kind}
              </button>
            ))}
          </div>
          <div className="timer-ring">
            <Ring
              value={Math.round((100 * remaining) / totalSeconds)}
              size={245}
              stroke={9}
            >
              <span className="timer-time">
                {text}
                <small>{timer.kind.toUpperCase()}</small>
              </span>
            </Ring>
          </div>
          <Select
            label="Focus session category"
            value={timer.category}
            onChange={(category) => {
              if (!timer.end) setTimer({ ...timer, category })
            }}
            choices={[
              ...new Set([
                ...categories,
                ...data.categories.map((c) => c.title),
                timer.category,
              ]),
            ]}
          />
          <div className="timer-controls">
            <Button
              variant="primary"
              icon={timer.end && !failed ? Pause : Play}
              onClick={startPause}
            >
              {failed
                ? 'Retry saving'
                : timer.end
                  ? 'Pause'
                  : remaining === totalSeconds
                    ? 'Start'
                    : 'Resume'}
            </Button>
            <Button icon={RotateCcw} onClick={() => reset()}>
              Reset
            </Button>
          </div>
          <p className="muted">
            {timer.kind === 'Focus'
              ? '25 minutes of uninterrupted focus.'
              : 'Take a moment to recover before your next session.'}
          </p>
        </Panel>
        <div className="focus-side">
          <Panel title="Today’s focus">
            <div className="focus-total">
              <span className="tile-icon purple">
                <Clock3 size={24} />
              </span>
              <div>
                <strong>{minutes} min</strong>
                <span>Time focused today</span>
              </div>
            </div>
          </Panel>
          <Panel title="Session history" subtitle="Your most recent sessions">
            {history.length ? (
              history.slice(0, 10).map((s) => (
                <div className="compact-row" key={s.id}>
                  <span className="tile-icon purple">
                    {s.kind === 'Focus' ? (
                      <Zap size={17} />
                    ) : (
                      <Coffee size={17} />
                    )}
                  </span>
                  <div className="row-title">
                    <strong>
                      {s.kind} · {s.minutes} min
                    </strong>
                    <span>{s.category}</span>
                  </div>
                  <span className="row-date">{dateLabel(s.ended_at)}</span>
                </div>
              ))
            ) : (
              <Empty
                title="No sessions yet"
                detail="Finish a timer to start tracking your focus."
              />
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}
