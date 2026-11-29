export type Status = 'todo' | 'doing' | 'done'
export type Priority = 'Low' | 'Medium' | 'High' | 'Urgent'
type Row = { id: string }
export type Task = Row & {
  title: string
  description: string
  notes: string
  category: string
  priority: Priority
  status: Status
  due: string | null
  completed_at: string | null
  created_at: string
}
export type Subtask = Row & {
  task_id: string
  title: string
  done: boolean
  position: number
}
export type DailyTask = Row & {
  day: string
  title: string
  done: boolean
  created_at: string
  routine_id?: string | null
}
export type DailyRoutine = Row & {
  title: string
  starts_on: string
  ends_on: string | null
  created_at: string
  schedule_changes?: DailyScheduleChange[]
}
export type DailyScheduleChange = { from: string; days: number[] }
export type DailyRestDay = Row & { day: string }
export type Goal = Row & {
  title: string
  description: string
  category: string
  horizon: 'Short-term' | 'Long-term'
  target: number
  current: number
  unit: string
  due: string | null
  color: string
}
export type Milestone = Row & {
  goal_id: string
  title: string
  due: string | null
  done: boolean
}
export type Habit = Row & {
  title: string
  description: string
  color: string
  days: number[]
  started: string
}
export type Check = Row & { habit_id: string; day: string }
export type Focus = Row & {
  kind: 'Focus' | 'Short break' | 'Long break'
  minutes: number
  category: string
  ended_at: string
}
export type Notice = Row & {
  title: string
  detail: string
  created_at: string
  read: boolean
  remind_on?: string | null
}
export type Category = Row & { title: string }
export type Profile = Row & { name: string; reminders: boolean }
export type Data = {
  tasks: Task[]
  daily_tasks: DailyTask[]
  daily_routines: DailyRoutine[]
  daily_rest_days: DailyRestDay[]
  subtasks: Subtask[]
  goals: Goal[]
  milestones: Milestone[]
  habits: Habit[]
  habit_checks: Check[]
  focus_sessions: Focus[]
  notifications: Notice[]
  categories: Category[]
  profiles: Profile[]
}
export type Table = keyof Data
export const empty: Data = {
  tasks: [],
  daily_tasks: [],
  daily_routines: [],
  daily_rest_days: [],
  subtasks: [],
  goals: [],
  milestones: [],
  habits: [],
  habit_checks: [],
  focus_sessions: [],
  notifications: [],
  categories: [],
  profiles: [],
}
export const tables = Object.keys(empty) as Table[]
export const categories = ['Work', 'Learning', 'Personal', 'Health']
export const colors = ['#6366f1', '#06b6d4', '#22c55e', '#f59e0b', '#ec4899']
export const priorities: Priority[] = ['Low', 'Medium', 'High', 'Urgent']
export const statuses: Record<Status, string> = {
  todo: 'To do',
  doing: 'In progress',
  done: 'Completed',
}
export const id = () => crypto.randomUUID()
export function iso(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
export const today = () => iso()
export const dateOf = (value: string) =>
  new Date(value.length === 10 ? value + 'T12:00:00' : value)
export function shift(day: string, count: number) {
  const date = dateOf(day)
  date.setDate(date.getDate() + count)
  return iso(date)
}
export function weekOf(day: string) {
  return shift(day, -((dateOf(day).getDay() + 6) % 7))
}
export function monthStart(day: string) {
  const date = dateOf(day)
  date.setDate(1)
  return iso(date)
}
export function daysFrom(day: string, length: number) {
  return Array.from({ length }, (_, i) => shift(day, i))
}
export const dateLabel = (
  day: string | null,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
) => (day ? dateOf(day).toLocaleDateString(undefined, options) : 'No date')
export const percent = (numerator: number, denominator: number) =>
  denominator
    ? Math.min(100, Math.max(0, Math.round((100 * numerator) / denominator)))
    : 0
export function taskEfficiency(
  tasks: readonly Pick<Task, 'due' | 'status'>[],
  start: string,
  through: string,
) {
  const due = tasks.filter(
    (task) => task.due && task.due >= start && task.due <= through,
  )
  const completed = due.filter((task) => task.status === 'done').length
  return {
    completed,
    total: due.length,
    percentage: due.length ? percent(completed, due.length) : null,
  }
}
export const taskDay = (task: Task) =>
  task.completed_at ? iso(dateOf(task.completed_at)) : ''
export const isScheduled = (habit: Habit, day: string) =>
  day >= habit.started && habit.days.includes(dateOf(day).getDay())
export function habitStats(habit: Habit, checks: Check[]) {
  const marks = new Set(
    checks
      .filter((check) => check.habit_id === habit.id)
      .map((check) => check.day),
  )
  let longest = 0,
    current = 0,
    count = 0,
    possible = 0
  for (let day = habit.started; day <= today(); day = shift(day, 1))
    if (isScheduled(habit, day)) {
      possible++
      if (marks.has(day)) {
        count++
        current++
        longest = Math.max(current, longest)
      } else if (day !== today()) current = 0
    }
  return { current, longest, rate: percent(count, possible) }
}
export function activityDays(data: Data) {
  return new Set(
    [
      ...data.tasks.map(taskDay),
      ...data.habit_checks.map((c) => c.day),
      ...data.focus_sessions
        .filter((s) => s.kind === 'Focus')
        .map((s) => iso(dateOf(s.ended_at))),
    ].filter(Boolean),
  )
}
export function streak(data: Data) {
  const dates = activityDays(data)
  let total = 0
  for (
    let day = dates.has(today()) ? today() : shift(today(), -1);
    dates.has(day);
    day = shift(day, -1)
  )
    total++
  return total
}
export function trends(data: Data, span: number) {
  return daysFrom(shift(today(), 1 - span), span).map((day) => ({
    day,
    date: dateLabel(day, {
      weekday: span === 7 ? 'short' : undefined,
      month: span === 7 ? undefined : 'short',
      day: span === 7 ? undefined : 'numeric',
    }),
    tasks: data.tasks.filter((t) => taskDay(t) === day).length,
    habits: data.habit_checks.filter((c) => c.day === day).length,
    focus: data.focus_sessions
      .filter((s) => s.kind === 'Focus' && iso(dateOf(s.ended_at)) === day)
      .reduce((sum, s) => sum + s.minutes, 0),
  }))
}
