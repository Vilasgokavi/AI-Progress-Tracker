import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListPlus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  allWeekdays,
  checklistForDay,
  dailyProgress,
  dailyTaskProgress,
  isRestDay,
  routineIsActive,
  routineWeekdays,
  type DailyProgress,
  type DailyTaskProgress,
} from './daily-progress'
import { RestDaySummary, RestDaysButton, WeekdayPicker } from './daily-schedule'
import {
  dateLabel,
  dateOf,
  id,
  iso,
  shift,
  today,
  type DailyRoutine,
  type DailyTask,
} from './model'
import { useStore } from './store'
import {
  Button,
  CheckButton,
  Empty,
  Field,
  IconButton,
  Meter,
  Modal,
  PageTitle,
  Panel,
  Ring,
} from './ui'
import './daily-tracker.css'
import './tracker-views.css'
import { sameCheck } from './checklist-sync'

const titleLimit = 120
const batchLimit = 100
const fullDate = {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
} as const

function rangeLabel(start: string, end: string) {
  const year = new Date().getFullYear()
  const format = (day: string) =>
    dateLabel(day, {
      month: 'short',
      day: 'numeric',
      year: dateOf(day).getFullYear() === year ? undefined : 'numeric',
    })
  return start === end ? format(start) : format(start) + ' – ' + format(end)
}

function countLabel({ completed, total }: DailyProgress) {
  return total
    ? completed + ' of ' + total + ' tasks completed'
    : 'No tasks scheduled'
}

function TrackerMetric({
  label,
  period,
  summary,
  color,
  visual,
}: {
  label: string
  period: string
  summary: DailyProgress
  color: string
  visual?: ReactNode
}) {
  return (
    <Panel
      className={'daily-metric' + (visual ? ' daily-metric-with-visual' : '')}
    >
      <div>
        <h2>{label}</h2>
        <p>{countLabel(summary)}</p>
        <p className="daily-metric-period">{period}</p>
      </div>
      <Ring value={summary.percentage ?? 0} size={62} stroke={5} color={color}>
        {summary.percentage === null ? '—' : summary.percentage + '%'}
      </Ring>
      {visual && <div className="daily-metric-visual">{visual}</div>}
    </Panel>
  )
}

export function DailyEfficiencyCards({
  stats,
  date,
  currentDay,
  visuals,
}: {
  stats: ReturnType<typeof dailyProgress>
  date: string
  currentDay: string
  visuals?: Record<'daily' | 'weekly' | 'monthly', ReactNode>
}) {
  return (
    <div className="daily-metrics">
      <TrackerMetric
        label="Daily efficiency"
        period={date === currentDay ? 'Today' : rangeLabel(date, date)}
        summary={stats.daily}
        color="var(--primary)"
        visual={visuals?.daily}
      />
      <TrackerMetric
        label="Weekly efficiency"
        period={rangeLabel(stats.weekly.start, stats.weekly.end)}
        summary={stats.weekly}
        color="var(--cyan)"
        visual={visuals?.weekly}
      />
      <TrackerMetric
        label="Monthly efficiency"
        period={rangeLabel(stats.monthly.start, stats.monthly.end)}
        summary={stats.monthly}
        color="var(--violet)"
        visual={visuals?.monthly}
      />
    </div>
  )
}

export function useCurrentDay() {
  const [currentDay, setCurrentDay] = useState(today)
  useEffect(() => {
    const updateDay = () => setCurrentDay(today())
    const timer = window.setInterval(updateDay, 30_000)
    window.addEventListener('focus', updateDay)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', updateDay)
    }
  }, [])
  return currentDay
}

export function DailyTracker() {
  const { data } = useStore()
  const currentDay = useCurrentDay()
  const [search, setSearch] = useSearchParams()
  const selection = search.get('date')
  const date =
    selection &&
    /^\d{4}-\d{2}-\d{2}$/.test(selection) &&
    selection <= currentDay &&
    iso(dateOf(selection)) === selection
      ? selection
      : currentDay

  function selectDay(day: string) {
    if (day && day <= currentDay) {
      setSearch(day === currentDay ? {} : { date: day }, { replace: true })
    }
  }

  const stats = dailyProgress(data, date, currentDay)

  return (
    <div className="daily-tracker">
      <PageTitle
        title="Daily tracker"
        description="Check off your repeating tasks for the selected day."
      />
      <div className="daily-date-bar">
        <div className="calendar-nav">
          <IconButton
            icon={ChevronLeft}
            label="Previous day"
            onClick={() => selectDay(shift(date, -1))}
          />
          <input
            type="date"
            aria-label="Checklist date"
            value={date}
            max={currentDay}
            onChange={(event) => selectDay(event.target.value)}
          />
          <IconButton
            icon={ChevronRight}
            label="Next day"
            disabled={date === currentDay}
            onClick={() => selectDay(shift(date, 1))}
          />
        </div>
        <Button
          icon={CalendarDays}
          onClick={() => selectDay(currentDay)}
          disabled={date === currentDay}
        >
          Today
        </Button>
        <RestDaysButton today={currentDay} selectedDay={date} />
      </div>
      <RestDaySummary today={currentDay} />
      <DailyChecklist
        key={date}
        date={date}
        currentDay={currentDay}
        canEdit={date === currentDay}
        summary={stats.daily}
      />
      <DailyEfficiencyCards stats={stats} date={date} currentDay={currentDay} />
      <Link
        className="button button-secondary"
        to={'/app/analytics?month=' + date.slice(0, 7)}
      >
        View analytics
      </Link>
    </div>
  )
}

function DailyChecklist({
  date,
  currentDay,
  canEdit,
  summary,
}: {
  date: string
  currentDay: string
  canEdit: boolean
  summary: DailyProgress
}) {
  const { data, addDailyRoutines, notify } = useStore()
  const tasks = checklistForDay(data, date)
  const rates = dailyTaskProgress(data, tasks, date, currentDay)
  const activeRoutines = data.daily_routines.filter((routine) =>
    routineIsActive(routine, date),
  )
  const onChecklist = new Set(
    tasks.flatMap((task) => (task.routine_id ? [task.routine_id] : [])),
  )
  const offToday = activeRoutines.filter(
    (routine) => !onChecklist.has(routine.id),
  )
  const [manage, setManage] = useState(
    () => canEdit && tasks.length === 0 && activeRoutines.length === 0,
  )
  const [title, setTitle] = useState('')
  const [newDays, setNewDays] = useState(allWeekdays)
  const [adding, setAdding] = useState(false)
  const [bulk, setBulk] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const pending = useRef<{ titles: string; tasks: DailyRoutine[] } | null>(null)
  const selected = data.daily_routines.find((task) => task.id === editing)

  async function add(titles: string[]) {
    if (adding || !canEdit || !newDays.length) return false
    const signature = JSON.stringify([titles, newDays])
    if (pending.current?.titles !== signature) {
      const now = Date.now()
      pending.current = {
        titles: signature,
        tasks: titles.map((title, index) => ({
          id: id(),
          starts_on: date,
          ends_on: null,
          title,
          created_at: new Date(now + index).toISOString(),
          ...(newDays.length < 7
            ? { schedule_changes: [{ from: date, days: newDays }] }
            : {}),
        })),
      }
    }
    setAdding(true)
    const success = await addDailyRoutines(pending.current.tasks)
    setAdding(false)
    if (success) {
      pending.current = null
      notify(
        titles.length === 1
          ? 'Daily task added'
          : titles.length + ' daily tasks added',
      )
    }
    return success
  }

  return (
    <Panel
      title="Daily checklist"
      subtitle={dateLabel(date, fullDate)}
      className="daily-checklist"
      action={
        canEdit &&
        (tasks.length > 0 || activeRoutines.length > 0) && (
          <Button
            icon={manage ? undefined : Pencil}
            disabled={adding}
            onClick={() => setManage(!manage)}
          >
            {manage ? 'Done editing' : 'Edit checklist'}
          </Button>
        )
      }
    >
      {canEdit && manage && (
        <div className="form-stack">
          <WeekdayPicker
            label="Days for new tasks"
            days={newDays}
            disabled={adding}
            onChange={setNewDays}
          />
          <div className="daily-edit-tools">
            <form
              className="input-row daily-add"
              onSubmit={async (event) => {
                event.preventDefault()
                if (title.trim() && (await add([title.trim()]))) setTitle('')
              }}
            >
              <input
                aria-label="New daily task"
                placeholder="Add a repeating task…"
                maxLength={titleLimit}
                value={title}
                disabled={adding}
                onChange={(event) => setTitle(event.target.value)}
              />
              <Button
                type="submit"
                icon={Plus}
                variant="primary"
                disabled={adding || !title.trim() || !newDays.length}
              >
                Add task
              </Button>
            </form>
            <Button
              icon={ListPlus}
              onClick={() => setBulk(true)}
              disabled={adding || !newDays.length}
            >
              Add multiple
            </Button>
          </div>
        </div>
      )}
      {tasks.length ? (
        <>
          <div className="daily-checklist-progress">
            <div className="daily-checklist-status" role="status">
              <span>{countLabel(summary)}</span>
              <strong>{summary.percentage}%</strong>
            </div>
            <Meter value={summary.percentage ?? 0} />
          </div>
          <ul className="tracker-checklist">
            {tasks.map((task) => (
              <DailyTaskRow
                key={task.id}
                task={task}
                rates={rates.get(task.id)!}
                onEdit={
                  canEdit && manage && task.routine_id
                    ? () => setEditing(task.id)
                    : undefined
                }
              />
            ))}
          </ul>
        </>
      ) : (
        <Empty
          title={isRestDay(data, date) ? 'Rest day' : 'No tasks for this date'}
          detail={
            isRestDay(data, date)
              ? 'This date is outside your efficiency calculation.'
              : canEdit && activeRoutines.length === 0
                ? 'Add repeating tasks and choose the days you want to do them.'
                : 'Repeating tasks appear on their scheduled dates.'
          }
        />
      )}
      {canEdit && manage && offToday.length > 0 && (
        <div className="unscheduled-routines">
          <h3>Not scheduled today</h3>
          <ul className="tracker-checklist">
            {offToday.map((task) => (
              <li key={task.id} className="tracker-checklist-row">
                <span className="daily-task-title">{task.title}</span>
                <IconButton
                  icon={Pencil}
                  label={'Edit ' + task.title}
                  onClick={() => setEditing(task.id)}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      {bulk && (
        <BulkDailyTasks
          saving={adding}
          onSave={add}
          onClose={() => setBulk(false)}
        />
      )}
      {selected && (
        <EditDailyTask
          task={selected}
          date={date}
          onClose={() => setEditing(null)}
        />
      )}
    </Panel>
  )
}

function DailyTaskRow({
  task,
  rates,
  onEdit,
}: {
  task: DailyTask
  rates: DailyTaskProgress
  onEdit?: () => void
}) {
  const { setDailyTaskDone, checklistChanges } = useStore()
  const [saving, setSaving] = useState(false)
  const queued = checklistChanges.find((change) => sameCheck(task, change.task))

  return (
    <li
      className={
        'tracker-checklist-row' + (task.done ? ' daily-task-done' : '')
      }
    >
      <CheckButton
        checked={task.done}
        disabled={saving || Boolean(queued)}
        label={(task.done ? 'Uncheck ' : 'Complete ') + task.title}
        onClick={async () => {
          setSaving(true)
          await setDailyTaskDone(task, !task.done)
          setSaving(false)
        }}
      />
      <div className="daily-task-info">
        <span className="daily-task-title">{task.title}</span>
        {queued && (
          <Link className="text-link" to="/app/settings#workspace-data">
            {queued.error ? 'Sync issue' : 'Waiting to sync'}
          </Link>
        )}
        <dl className="daily-task-rates">
          {(
            [
              ['Week', rates.weekly],
              ['Month', rates.monthly],
            ] as const
          ).map(([label, rate]) => (
            <div
              key={label}
              title={
                rate.completed +
                ' of ' +
                rate.total +
                ' scheduled days completed'
              }
            >
              <dt>{label}</dt>
              <dd>{rate.percentage === null ? '—' : rate.percentage + '%'}</dd>
            </div>
          ))}
        </dl>
      </div>
      {onEdit && (
        <IconButton
          icon={Pencil}
          label={'Edit ' + task.title}
          onClick={onEdit}
          disabled={saving}
        />
      )}
    </li>
  )
}

function BulkDailyTasks({
  saving,
  onSave,
  onClose,
}: {
  saving: boolean
  onSave: (titles: string[]) => Promise<boolean>
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const titles = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const invalidLine = titles.findIndex((title) => title.length > titleLimit)
  const error =
    titles.length > batchLimit
      ? 'Add up to 100 tasks at a time.'
      : invalidLine >= 0
        ? 'Task ' + (invalidLine + 1) + ' must be 120 characters or fewer.'
        : undefined

  return (
    <Modal
      title="Add multiple daily tasks"
      description="Enter one repeating task per line."
      onClose={() => {
        if (!saving) onClose()
      }}
    >
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault()
          if (titles.length && !error && (await onSave(titles))) onClose()
        }}
      >
        <Field label="Task list" error={error}>
          <textarea
            rows={8}
            value={text}
            disabled={saving}
            onChange={(event) => setText(event.target.value)}
            placeholder={'Review notes\nExercise\nPlan tomorrow'}
          />
        </Field>
        <div className="modal-footer">
          <span className="spacer" />
          <Button
            variant="primary"
            type="submit"
            disabled={saving || !titles.length || !!error}
          >
            {saving
              ? 'Adding…'
              : 'Add ' +
                titles.length +
                (titles.length === 1 ? ' task' : ' tasks')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function EditDailyTask({
  task,
  date,
  onClose,
}: {
  task: DailyRoutine
  date: string
  onClose: () => void
}) {
  const { updateDailyRoutine, changeDailySchedule, notify } = useStore()
  const [original] = useState(task)
  const [title, setTitle] = useState(original.title)
  const start = shift(date, 1)
  const existingDays = routineWeekdays(original, start)
  const [days, setDays] = useState([...existingDays])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)

  return (
    <Modal
      title="Edit daily task"
      description="Schedule changes start tomorrow. Past checkmarks stay in your history."
      onClose={() => {
        if (!saving) onClose()
      }}
    >
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault()
          const next = title.trim()
          if (!next || saving || !days.length) return
          setSaving(true)
          const changed =
            days.length !== existingDays.length ||
            days.some((day) => !existingDays.includes(day))
          if (changed && (
            (next !== original.title && next !== task.title && original.title !== task.title) ||
            JSON.stringify(routineWeekdays(task, start)) !== JSON.stringify(existingDays)
          )) {
            notify('This routine changed on another device. Review the latest schedule before saving.')
            setSaving(false)
            return
          }
          const saved = changed
            ? await changeDailySchedule(task.id, next === original.title ? task.title : next, { from: start, days })
            : await updateDailyRoutine(original, { title: next })
          if (saved) onClose()
          else setSaving(false)
        }}
      >
        <Field label="Task name">
          <input
            value={title}
            maxLength={titleLimit}
            disabled={saving}
            required
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <WeekdayPicker
          label="Repeats on"
          days={days}
          disabled={saving}
          onChange={setDays}
        />
        <div className="modal-footer">
          <Button
            icon={Trash2}
            variant="danger"
            disabled={saving}
            onClick={async () => {
              if (!confirmDelete) {
                setConfirmDelete(true)
                return
              }
              setSaving(true)
              if (await updateDailyRoutine(task, { ends_on: date })) {
                notify('Task removed from the repeating checklist')
                onClose()
              } else setSaving(false)
            }}
          >
            {confirmDelete ? 'Confirm removal' : 'Remove task'}
          </Button>
          <span className="spacer" />
          <Button
            variant="primary"
            type="submit"
            disabled={saving || !title.trim() || !days.length}
          >
            Save task
          </Button>
        </div>
      </form>
    </Modal>
  )
}
