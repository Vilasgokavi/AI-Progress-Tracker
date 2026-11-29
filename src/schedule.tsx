import { useState } from 'react'
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { CalendarEfficiency } from './calendar-efficiency'
import {
  checklistForDay,
  dailyCompletionStatus,
  dailyProgress,
  dailyProgressForDates,
  isRestDay,
} from './daily-progress'
import { RestDaySummary } from './daily-schedule'
import { useCurrentDay } from './daily-tracker'
import {
  dateLabel,
  dateOf,
  daysFrom,
  id,
  iso,
  isScheduled,
  monthStart,
  shift,
  today,
  weekOf,
  type Task,
} from './model'
import { useStore } from './store'
import { Button, Empty, IconButton, PageTitle, Panel, Select } from './ui'

export function moveMonth(day: string, count: number) {
  const date = dateOf(monthStart(day))
  date.setMonth(date.getMonth() + count)
  return iso(date)
}
export function monthGrid(day: string) {
  const first = monthStart(day)
  return daysFrom(weekOf(first), 42)
}
type CalendarEvent = {
  id: string
  day: string
  title: string
  kind: string
  task?: Task
  link?: string
}
export function Schedule({
  tasks,
  tasksOnly = false,
  onTask,
}: {
  tasks?: Task[]
  tasksOnly?: boolean
  onTask: (task: Task) => void
}) {
  const { data, save, notify } = useStore()
  const [view, setView] = useState('Month')
  const [cursor, setCursor] = useState(today)
  const [selected, setSelected] = useState(today)
  const list = tasks ?? data.tasks
  const title =
    view === 'Day'
      ? dateLabel(cursor, { dateStyle: 'full' })
      : view === 'Week'
        ? dateLabel(weekOf(cursor)) +
          ' – ' +
          dateLabel(shift(weekOf(cursor), 6))
        : dateLabel(cursor, { month: 'long', year: 'numeric' })
  const grid =
    view === 'Month'
      ? monthGrid(cursor)
      : view === 'Week'
        ? daysFrom(weekOf(cursor), 7)
        : [cursor]
  const currentDay = useCurrentDay()
  const activeDay = view === 'Day' ? cursor : selected
  const selectedDateLabel = dateLabel(activeDay, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
  const completion = tasksOnly
    ? undefined
    : dailyProgressForDates(data, grid, currentDay)
  const efficiency = tasksOnly
    ? undefined
    : dailyProgress(data, activeDay, currentDay)
  const selectedIsRest = isRestDay(data, activeDay)
  const selectedTasks =
    !tasksOnly && activeDay <= currentDay
      ? checklistForDay(data, activeDay)
      : []
  function events(day: string) {
    const rows: CalendarEvent[] = list
      .filter((task) => task.due === day)
      .map((task) => ({
        id: task.id,
        day,
        title: task.title,
        kind: 'task',
        task,
      }))
    if (!tasksOnly) {
      rows.push(
        ...data.goals
          .filter((g) => g.due === day)
          .map((g) => ({
            id: g.id,
            day,
            title: g.title,
            kind: 'goal',
            link: '/app/goals-habits',
          })),
      )
      rows.push(
        ...data.milestones
          .filter((m) => m.due === day)
          .map((m) => ({
            id: m.id,
            day,
            title: m.title,
            kind: 'goal',
            link: '/app/goals-habits',
          })),
      )
      rows.push(
        ...data.habits
          .filter((h) => isScheduled(h, day))
          .map((h) => ({
            id: h.id,
            day,
            title: h.title,
            kind: 'habit',
            link: '/app/goals-habits?view=habits',
          })),
      )
    }
    return rows
  }
  const selectedEvents = events(activeDay)
  const upcomingEvents = tasksOnly
    ? []
    : daysFrom(currentDay, 14)
        .flatMap(events)
        .filter((event) => event.kind !== 'habit')
        .slice(0, 8)
  function move(count: number) {
    const next =
      view === 'Month'
        ? moveMonth(cursor, count)
        : shift(cursor, count * (view === 'Week' ? 7 : 1))
    setCursor(next)
    setSelected(next)
  }
  async function remind(event: CalendarEvent) {
    const label = event.title + ' · ' + dateLabel(event.day)
    if (
      data.notifications.some(
        (note) => note.detail === label && note.remind_on === event.day,
      )
    ) {
      notify('A reminder is already scheduled')
      return
    }
    if (
      await save('notifications', {
        id: id(),
        title: 'Calendar reminder',
        detail: label,
        remind_on: event.day,
        created_at: new Date().toISOString(),
        read: false,
      })
    )
      notify('Reminder scheduled for ' + dateLabel(event.day))
  }
  return (
    <>
      {!tasksOnly && (
        <PageTitle
          title="Calendar"
          description="See how much of your Daily Tracker checklist you finished each day."
        />
      )}
      <Panel className="calendar-panel">
        <div className="toolbar">
          <div className="calendar-nav">
            <IconButton
              icon={ChevronLeft}
              label="Previous period"
              onClick={() => move(-1)}
            />
            <h2>{title}</h2>
            <IconButton
              icon={ChevronRight}
              label="Next period"
              onClick={() => move(1)}
            />
          </div>
          <div className="toolbar">
            <Button
              onClick={() => {
                setCursor(today())
                setSelected(today())
              }}
            >
              Today
            </Button>
            <Select
              label="Calendar view"
              value={view}
              onChange={(v) => {
                setView(v)
                setCursor(selected)
              }}
              choices={['Month', 'Week', 'Day']}
            />
          </div>
        </div>
        {!tasksOnly && (
          <>
            <RestDaySummary today={currentDay} />
            <ul
              className="completion-calendar-legend"
              aria-label="Daily Tracker calendar legend"
            >
              <li data-completion="all">All completed</li>
              <li data-completion="partial">Some completed</li>
              <li data-completion="none">None completed</li>
              <li data-completion="rest">Rest day</li>
            </ul>
          </>
        )}
        <div
          className={
            'calendar-grid ' +
            view.toLowerCase() +
            (tasksOnly ? '' : ' completion-calendar')
          }
        >
          {view !== 'Day' &&
            ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
              <strong key={day}>{day}</strong>
            ))}
          {grid.map((day) => {
            const dayEvents = tasksOnly ? events(day) : []
            const summary = completion?.get(day)
            const rest = !tasksOnly && isRestDay(data, day)
            const status = rest ? 'rest' : dailyCompletionStatus(summary)
            const description = tasksOnly
              ? dayEvents.length + ' events'
              : rest
                ? 'Rest day'
                : summary?.total
                  ? summary.completed +
                    ' of ' +
                    summary.total +
                    ' Daily Tracker tasks completed'
                  : day <= currentDay
                    ? 'No Daily Tracker tasks scheduled'
                    : 'Upcoming date'
            const previewCount = view === 'Month' ? 2 : 6
            return (
              <button
                key={day}
                type="button"
                aria-label={
                  dateLabel(day, { dateStyle: 'full' }) + ' · ' + description
                }
                title={tasksOnly ? undefined : description}
                aria-pressed={selected === day}
                data-completion={status}
                className={
                  'calendar-day ' +
                  (view === 'Month' && day.slice(0, 7) !== cursor.slice(0, 7)
                    ? 'outside '
                    : '') +
                  (day === currentDay ? 'is-today' : '')
                }
                onClick={() => setSelected(day)}
              >
                <b>{dateOf(day).getDate()}</b>
                {dayEvents.slice(0, previewCount).map((event) => (
                  <span
                    key={event.id}
                    className={'calendar-event ' + event.kind}
                  >
                    {event.title}
                  </span>
                ))}
                {dayEvents.length > previewCount && (
                  <small>+{dayEvents.length - previewCount} more</small>
                )}
              </button>
            )
          })}
        </div>
      </Panel>
      {efficiency && (
        <CalendarEfficiency
          stats={efficiency}
          date={activeDay}
          currentDay={currentDay}
        />
      )}
      <div className="detail-grid">
        {tasksOnly ? (
          <Panel title={selectedDateLabel} subtitle="Scheduled activities">
            {selectedEvents.length ? (
              selectedEvents.map((event) => (
                <EventRow key={event.id} event={event} onTask={onTask} />
              ))
            ) : (
              <Empty
                title="Nothing scheduled"
                detail="Pick another day to view its activities."
              />
            )}
          </Panel>
        ) : (
          <>
            <Panel
              className="calendar-daily-checklist"
              title="Daily Tracker checklist"
              subtitle={selectedDateLabel}
              action={
                activeDay <= currentDay && (
                  <Link
                    className="text-link"
                    to={'/app/daily?date=' + activeDay}
                  >
                    Open checklist
                  </Link>
                )
              }
            >
              {selectedTasks.length ? (
                <ul className="tracker-checklist">
                  {selectedTasks.map((task) => (
                    <li
                      className="tracker-checklist-row calendar-checklist-row"
                      key={task.id}
                    >
                      {task.done ? (
                        <CheckCircle2
                          size={18}
                          className="calendar-checklist-check"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          size={18}
                          className="calendar-checklist-unchecked"
                          aria-hidden="true"
                        />
                      )}
                      <span>{task.title}</span>
                      <small className="muted">
                        {task.done ? 'Completed' : 'To do'}
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty
                  title={
                    selectedIsRest
                      ? 'Rest day'
                      : activeDay > currentDay
                        ? 'Upcoming date'
                        : 'No Daily Tracker tasks scheduled'
                  }
                  detail={
                    selectedIsRest
                      ? 'This date is outside your efficiency calculation.'
                      : activeDay > currentDay
                        ? 'Check-ins open on this date.'
                        : 'Choose another date or open Daily Tracker to manage your checklist.'
                  }
                />
              )}
            </Panel>
            <div className="calendar-agenda">
              {selectedEvents.length > 0 && (
                <details className="panel calendar-other-activities">
                  <summary>Other scheduled activities</summary>
                  {selectedEvents.map((event) => (
                    <EventRow
                      key={event.id}
                      event={event}
                      onTask={onTask}
                      onRemind={() => void remind(event)}
                    />
                  ))}
                </details>
              )}
              <Panel
                title="Coming up"
                subtitle="Deadlines and milestones in the next two weeks"
              >
                {upcomingEvents.map((event) => (
                  <EventRow key={event.id} event={event} onTask={onTask} />
                ))}
                {!upcomingEvents.length && (
                  <Empty
                    title="No upcoming deadlines"
                    detail="Dated tasks and milestones will show up here."
                  />
                )}
              </Panel>
            </div>
          </>
        )}
      </div>
    </>
  )
}
function EventRow({
  event,
  onTask,
  onRemind,
}: {
  event: CalendarEvent
  onTask: (task: Task) => void
  onRemind?: () => void
}) {
  const detail = (
    <>
      <strong>{event.title}</strong>
      <span>
        {dateLabel(event.day)} ·{' '}
        {event.kind === 'habit' ? 'Habit tracker' : event.kind}
      </span>
    </>
  )
  return (
    <div className="compact-row">
      <span
        className={
          'tile-icon ' +
          (event.kind === 'task'
            ? 'purple'
            : event.kind === 'goal'
              ? 'cyan'
              : 'green')
        }
      >
        <CalendarDays size={16} />
      </span>
      {event.task ? (
        <button className="row-title" onClick={() => onTask(event.task!)}>
          {detail}
        </button>
      ) : (
        <a className="row-title" href={'#' + event.link}>
          {detail}
        </a>
      )}
      {onRemind && (
        <IconButton
          icon={Bell}
          label={'Add reminder for ' + event.title}
          onClick={onRemind}
        />
      )}
    </div>
  )
}
