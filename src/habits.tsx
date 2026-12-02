import { useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flame,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  colors,
  dateLabel,
  dateOf,
  daysFrom,
  habitStats,
  id,
  isScheduled,
  shift,
  today,
  weekOf,
  type Check,
  type Habit,
} from './model'
import { monthGrid, moveMonth } from './schedule'
import { useStore } from './store'
import {
  Button,
  CheckButton,
  Empty,
  Field,
  IconButton,
  Modal,
  Panel,
} from './ui'

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function Heatmap({
  checks,
  weeks = 18,
}: {
  checks: Check[]
  weeks?: number
}) {
  const counts = new Map<string, number>()
  for (const check of checks)
    counts.set(check.day, (counts.get(check.day) ?? 0) + 1)
  const columns = Array.from({ length: weeks }, (_, i) =>
    daysFrom(shift(weekOf(today()), (i - weeks + 1) * 7), 7),
  )
  return (
    <div className="heatmap-scroll">
      <div
        className="heatmap"
        role="img"
        aria-label={'Habit completions across ' + weeks + ' weeks'}
      >
        {columns.map((column, i) => (
          <div className="heat-col" key={column[0]}>
            <span>
              {i === 0 ||
              column[0].slice(0, 7) !== columns[i - 1][0].slice(0, 7)
                ? dateLabel(column[0], { month: 'short' })
                : ''}
            </span>
            {column.map((day) => {
              const count = counts.get(day) ?? 0
              return (
                <i
                  key={day}
                  className={'heat-' + Math.min(4, count)}
                  title={
                    dateLabel(day, { dateStyle: 'medium' }) +
                    ' · ' +
                    count +
                    ' completions'
                  }
                />
              )
            })}
          </div>
        ))}
      </div>
      <div className="heat-legend">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} className={'heat-' + i} />
        ))}
        <span>More</span>
      </div>
    </div>
  )
}
export function Habits() {
  const { data, save, remove } = useStore()
  const [editor, setEditor] = useState<Habit | null>()
  const [view, setView] = useState('Week'),
    [cursor, setCursor] = useState(today),
    [selected, setSelected] = useState(today),
    [busy, setBusy] = useState<string[]>([])
  function has(habit: Habit, day: string) {
    return data.habit_checks.find(
      (c) => c.habit_id === habit.id && c.day === day,
    )
  }
  async function toggle(habit: Habit, day: string) {
    const slot = habit.id + day
    if (busy.includes(slot) || !isScheduled(habit, day) || day > today()) return
    setBusy((previous) => [...previous, slot])
    const check = has(habit, day)
    if (check) await remove('habit_checks', check.id)
    else await save('habit_checks', { id: id(), habit_id: habit.id, day })
    setBusy((previous) => previous.filter((key) => key !== slot))
  }
  const week = daysFrom(weekOf(cursor), 7)
  const grid = monthGrid(cursor)
  const currentDay = today()
  return (
    <>
      <Panel
        title="Today’s habits"
        action={
          <Button variant="primary" icon={Plus} onClick={() => setEditor(null)}>
            New habit
          </Button>
        }
      >
        {data.habits.length ? (
          <ul className="tracker-checklist">
            {data.habits.map((habit) => {
              const done = !!has(habit, currentDay)
              const scheduled = isScheduled(habit, currentDay)
              return (
                <li className="tracker-checklist-row" key={habit.id}>
                  {scheduled && (
                    <CheckButton
                      checked={done}
                      label={(done ? 'Uncheck ' : 'Complete ') + habit.title}
                      disabled={busy.includes(habit.id + currentDay)}
                      onClick={() => void toggle(habit, currentDay)}
                    />
                  )}
                  <button
                    type="button"
                    className="tracker-habit-title"
                    onClick={() => setEditor(habit)}
                  >
                    {habit.title}
                  </button>
                  {!scheduled && (
                    <span className="muted">Scheduled on other days</span>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <Empty
            title="No habits yet"
            detail="Add a routine you’d like to repeat."
          />
        )}
      </Panel>
      <details className="tracker-history" hidden={!data.habits.length}>
        <summary>Habit history</summary>
        <div>
          <Panel
            className="habit-panel"
            title="Past check-ins"
            subtitle="Check off habits for the days you completed them."
            action={
              <div className="segmented">
                {['Week', 'Month'].map((v) => (
                  <button
                    key={v}
                    aria-pressed={v === view}
                    onClick={() => setView(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
            }
          >
            <div className="calendar-nav habit-nav">
              <IconButton
                icon={ChevronLeft}
                label="Previous habit period"
                onClick={() =>
                  setCursor(
                    view === 'Week' ? shift(cursor, -7) : moveMonth(cursor, -1),
                  )
                }
              />
              <strong>
                {view === 'Week'
                  ? dateLabel(week[0]) + ' – ' + dateLabel(week[6])
                  : dateLabel(cursor, { month: 'long', year: 'numeric' })}
              </strong>
              <IconButton
                icon={ChevronRight}
                label="Next habit period"
                onClick={() =>
                  setCursor(
                    view === 'Week' ? shift(cursor, 7) : moveMonth(cursor, 1),
                  )
                }
              />
              <Button
                onClick={() => {
                  setCursor(today())
                  setSelected(today())
                }}
              >
                Today
              </Button>
            </div>
            {view === 'Week' ? (
              <div className="habit-scroll">
                <div className="habit-grid">
                  <strong>Habit</strong>
                  {week.map((day) => (
                    <strong
                      key={day}
                      className={day === today() ? 'habit-today' : ''}
                    >
                      {dateLabel(day, { weekday: 'short' })}
                      <small>{dateOf(day).getDate()}</small>
                    </strong>
                  ))}
                  {data.habits.map((h) => (
                    <div className="habit-grid-row" key={h.id}>
                      <button
                        className="row-title"
                        onClick={() => setEditor(h)}
                      >
                        <strong>
                          <i style={{ background: h.color }} />
                          {h.title}
                        </strong>
                      </button>
                      {week.map((day) => (
                        <div className="habit-cell" key={day}>
                          {isScheduled(h, day) ? (
                            <CheckButton
                              checked={!!has(h, day)}
                              label={h.title + ' · ' + dateLabel(day)}
                              disabled={
                                day > today() || busy.includes(h.id + day)
                              }
                              onClick={() => void toggle(h, day)}
                            />
                          ) : (
                            <span className="muted">–</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="calendar-grid habit-month">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(
                    (d) => (
                      <strong key={d}>{d}</strong>
                    ),
                  )}
                  {grid.map((d) => (
                    <button
                      className={
                        'calendar-day ' +
                        (d.slice(0, 7) !== cursor.slice(0, 7)
                          ? 'outside '
                          : '') +
                        (d === today() ? 'is-today' : '')
                      }
                      key={d}
                      aria-pressed={d === selected}
                      onClick={() => setSelected(d)}
                    >
                      <b>{dateOf(d).getDate()}</b>
                      <small>
                        {data.habit_checks.filter((c) => c.day === d).length ||
                          ''}
                      </small>
                    </button>
                  ))}
                </div>
                <div className="month-checks">
                  <h3>
                    <CalendarDays size={16} />
                    {dateLabel(selected, { dateStyle: 'long' })}
                  </h3>
                  {data.habits
                    .filter((h) => isScheduled(h, selected))
                    .map((h) => (
                      <div className="child-row" key={h.id}>
                        <CheckButton
                          checked={!!has(h, selected)}
                          label={h.title}
                          disabled={
                            selected > today() || busy.includes(h.id + selected)
                          }
                          onClick={() => void toggle(h, selected)}
                        />
                        <span>{h.title}</span>
                      </div>
                    ))}
                  {!data.habits.some((h) => isScheduled(h, selected)) && (
                    <p className="muted">No habits scheduled.</p>
                  )}
                </div>
              </>
            )}
          </Panel>
          <div className="card-grid habit-stats">
            {data.habits.map((h) => {
              const stats = habitStats(h, data.habit_checks)
              return (
                <Panel key={h.id}>
                  <button className="row-title" onClick={() => setEditor(h)}>
                    <strong>
                      <i style={{ background: h.color }} />
                      {h.title}
                    </strong>
                  </button>
                  <div className="habits-numbers">
                    <div>
                      <strong>
                        <Flame size={17} />
                        {stats.current}
                      </strong>
                      <span>Current streak</span>
                    </div>
                    <div>
                      <strong>{stats.longest}</strong>
                      <span>Longest streak</span>
                    </div>
                    <div>
                      <strong>{stats.rate}%</strong>
                      <span>Consistency</span>
                    </div>
                  </div>
                </Panel>
              )
            })}
          </div>
          <Panel
            title="Consistency heatmap"
            subtitle="Daily habit completions across the last 18 weeks"
          >
            <Heatmap checks={data.habit_checks} />
          </Panel>
        </div>
      </details>
      {editor !== undefined && (
        <HabitEditor habit={editor} onClose={() => setEditor(undefined)} />
      )}
    </>
  )
}
function HabitEditor({
  habit,
  onClose,
}: {
  habit: Habit | null
  onClose: () => void
}) {
  const { save, remove, notify } = useStore()
  const [recordId] = useState(() => habit?.id ?? id())
  const [title, setTitle] = useState(habit?.title ?? ''),
    [description, setDescription] = useState(habit?.description ?? ''),
    [color, setColor] = useState(habit?.color ?? colors[0]),
    [schedule, setSchedule] = useState(habit?.days ?? [0, 1, 2, 3, 4, 5, 6]),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false)
  return (
    <Modal
      title={habit ? 'Edit habit' : 'New habit'}
      description="Choose the days you want to repeat this routine."
      onClose={onClose}
    >
      <form
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!title.trim() || !schedule.length) return
          setBusy(true)
          if (
            await save('habits', {
              id: recordId,
              title: title.trim(),
              description,
              color,
              days: schedule,
              started: habit?.started ?? today(),
            }, habit ?? undefined)
          ) {
            notify(habit ? 'Habit updated' : 'Habit created')
            onClose()
          } else setBusy(false)
        }}
      >
        <Field label="Habit name">
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            required
          />
        </Field>
        <Field label="Description">
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={4000}
          />
        </Field>
        <Field label="Color">
          <select value={color} onChange={(e) => setColor(e.target.value)}>
            {colors.map((c, i) => (
              <option key={c} value={c}>
                {['Indigo', 'Cyan', 'Green', 'Amber', 'Pink'][i]}
              </option>
            ))}
          </select>
        </Field>
        <fieldset>
          <legend>Repeat on</legend>
          <div className="segmented day-picker">
            {[1, 2, 3, 4, 5, 6, 0].map((i) => (
              <button
                key={i}
                type="button"
                aria-pressed={schedule.includes(i)}
                onClick={() =>
                  setSchedule((prev) =>
                    prev.includes(i)
                      ? prev.filter((d) => d !== i)
                      : [...prev, i],
                  )
                }
              >
                {days[i]}
              </button>
            ))}
          </div>
          {!schedule.length && (
            <small className="error">Select at least one day.</small>
          )}
        </fieldset>
        <div className="modal-footer">
          {habit && (
            <Button
              icon={Trash2}
              variant="danger"
              disabled={busy}
              onClick={async () => {
                if (!confirm) {
                  setConfirm(true)
                  return
                }
                setBusy(true)
                if (await remove('habits', habit.id)) {
                  notify('Habit deleted')
                  onClose()
                } else setBusy(false)
              }}
            >
              {confirm ? 'Confirm delete' : 'Delete'}
            </Button>
          )}
          <span className="spacer" />
          <Button
            variant="primary"
            type="submit"
            disabled={busy || !title.trim() || !schedule.length}
          >
            {busy ? 'Saving…' : 'Save habit'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
