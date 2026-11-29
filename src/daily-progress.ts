import {
  dateOf,
  daysFrom,
  monthStart,
  percent,
  shift,
  weekOf,
  type DailyRoutine,
  type DailyTask,
  type Data,
} from './model'

type Count = { completed: number; total: number }
const zero: Count = { completed: 0, total: 0 }

function progress({ completed, total }: Count) {
  return {
    completed,
    total,
    percentage: total ? percent(completed, total) : null,
  }
}

export type DailyProgress = ReturnType<typeof progress>
export function dailyCompletionStatus(summary?: DailyProgress) {
  if (!summary?.total) return undefined
  if (summary.completed === summary.total) return 'all'
  return summary.completed ? 'partial' : 'none'
}
export type DailyTaskProgress = {
  weekly: DailyProgress
  monthly: DailyProgress
}

type DailyData = Pick<
  Data,
  'daily_tasks' | 'daily_routines' | 'daily_rest_days'
>
export const allWeekdays = [1, 2, 3, 4, 5, 6, 0]

export function routineIsActive(routine: DailyRoutine, day: string) {
  return routine.starts_on <= day && (!routine.ends_on || day < routine.ends_on)
}

export function routineWeekdays(
  routine: DailyRoutine,
  day: string,
): readonly number[] {
  const changes = routine.schedule_changes ?? []
  for (let index = changes.length - 1; index >= 0; index--) {
    if (changes[index].from <= day) return changes[index].days
  }
  return allWeekdays
}

export function routineIsScheduled(routine: DailyRoutine, day: string) {
  return (
    routineIsActive(routine, day) &&
    routineWeekdays(routine, day).includes(dateOf(day).getDay())
  )
}

export function isRestDay(data: Pick<Data, 'daily_rest_days'>, day: string) {
  return data.daily_rest_days.some((rest) => rest.day === day)
}

export function restDayCounts(
  data: Pick<Data, 'daily_rest_days'>,
  today: string,
) {
  const monday = weekOf(today)
  const month = monthStart(today)
  const taken = new Set(
    data.daily_rest_days
      .filter(({ day }) => day <= today)
      .map(({ day }) => day),
  )
  let weekly = 0
  let monthly = 0
  for (const day of taken) {
    if (day >= monday) weekly++
    if (day >= month) monthly++
  }
  return { weekly, monthly }
}

export function upgradeDailyChecklist(data: Data, date: string): Data {
  if (data.daily_routines.length) return data
  const latest = data.daily_tasks.reduce(
    (day, task) =>
      !task.routine_id && task.day <= date && task.day > day ? task.day : day,
    '',
  )
  const source = data.daily_tasks.filter(
    (task) => !task.routine_id && task.day === latest,
  )
  const recurringIds = new Set(source.map((task) => task.id))
  return {
    ...data,
    daily_routines: source.map(({ id, title, created_at }) => ({
      id,
      title,
      created_at,
      starts_on: date,
      ends_on: null,
    })),
    daily_tasks:
      latest === date
        ? data.daily_tasks.map((task) =>
            recurringIds.has(task.id) ? { ...task, routine_id: task.id } : task,
          )
        : data.daily_tasks,
  }
}

export function checklistForDay(data: DailyData, day: string): DailyTask[] {
  if (isRestDay(data, day)) return []
  const recorded = data.daily_tasks.filter((task) => task.day === day)
  const checked = new Set(
    recorded
      .filter((task) => task.routine_id && task.done)
      .map((task) => task.routine_id),
  )
  return [
    ...recorded.filter((task) => !task.routine_id),
    ...data.daily_routines
      .filter((routine) => routineIsScheduled(routine, day))
      .map((routine) => ({
        id: routine.id,
        routine_id: routine.id,
        day,
        title: routine.title,
        done: checked.has(routine.id),
        created_at: routine.created_at,
      })),
  ].sort(
    (a, b) =>
      a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  )
}

function countByDay({
  daily_tasks: tasks,
  daily_routines: routines,
  daily_rest_days,
}: DailyData) {
  const restDays = new Set(daily_rest_days.map(({ day }) => day))
  const counts = new Map<string, Count>()
  const checks = new Map<string, Set<string>>()
  for (const { day, done, routine_id } of tasks) {
    if (routine_id) {
      if (done) {
        const onDay = checks.get(day) ?? new Set<string>()
        onDay.add(routine_id)
        checks.set(day, onDay)
      }
      continue
    }
    const count = counts.get(day) ?? zero
    counts.set(day, {
      completed: count.completed + Number(done),
      total: count.total + 1,
    })
  }
  return (day: string) => {
    if (restDays.has(day)) return zero
    const legacy = counts.get(day) ?? zero
    const scheduled = routines.filter((routine) =>
      routineIsScheduled(routine, day),
    )
    const checked = checks.get(day)
    return {
      total: legacy.total + scheduled.length,
      completed:
        legacy.completed +
        scheduled.filter((routine) => checked?.has(routine.id)).length,
    }
  }
}

function range(
  count: (day: string) => Count,
  start: string,
  length: number,
  through: string,
) {
  const days = daysFrom(start, length)
    .filter((day) => day <= through)
    .map((day) => ({ day, ...progress(count(day)) }))
  const total = days.reduce(
    (sum, day) => ({
      completed: sum.completed + day.completed,
      total: sum.total + day.total,
    }),
    zero,
  )
  return { start, end: days.at(-1)?.day ?? start, days, ...progress(total) }
}

function monthLength(date: string) {
  const end = dateOf(date)
  end.setMonth(end.getMonth() + 1, 0)
  return end.getDate()
}

export function dailyProgressForDates(
  data: DailyData,
  dates: readonly string[],
  through: string,
) {
  const count = countByDay(data)
  return new Map(
    dates
      .filter((date) => date <= through)
      .map((date) => [date, progress(count(date))]),
  )
}

export function dailyTaskProgress(
  data: DailyData,
  entries: readonly DailyTask[],
  date: string,
  through: string,
): Map<string, DailyTaskProgress> {
  const checkedDays = new Map<string, Set<string>>()
  const restDays = new Set(data.daily_rest_days.map(({ day }) => day))
  for (const task of data.daily_tasks) {
    if (!task.done || !task.routine_id) continue
    const days = checkedDays.get(task.routine_id) ?? new Set<string>()
    days.add(task.day)
    checkedDays.set(task.routine_id, days)
  }
  const routines = new Map(
    data.daily_routines.map((routine) => [routine.id, routine]),
  )
  const monday = weekOf(date)
  const month = monthStart(date)
  const monthDays = monthLength(date)
  return new Map(
    entries.map((entry) => {
      const routine = entry.routine_id
        ? routines.get(entry.routine_id)
        : undefined
      const checked = routine ? checkedDays.get(routine.id) : undefined
      function count(day: string): Count {
        if (restDays.has(day)) return zero
        if (routine) {
          return routineIsScheduled(routine, day)
            ? { total: 1, completed: Number(checked?.has(day) ?? false) }
            : zero
        }
        return day === entry.day
          ? { total: 1, completed: Number(entry.done) }
          : zero
      }
      return [
        entry.id,
        {
          weekly: range(count, monday, 7, through),
          monthly: range(count, month, monthDays, through),
        },
      ]
    }),
  )
}

export function dailyProgress(data: DailyData, date: string, through: string) {
  const count = countByDay(data)
  return {
    daily: progress(date <= through ? count(date) : zero),
    weekly: range(count, weekOf(date), 7, through),
    monthly: range(count, monthStart(date), monthLength(date), through),
  }
}

export const weekYear = (day: string) =>
  dateOf(shift(weekOf(day), 3)).getFullYear()
export type AnalyticsGrouping = 'daily' | 'weekly' | 'monthly'
export type AnalyticsRow = DailyProgress & {
  start: string
  end: string
  week?: number
  restDays: number
}
const firstOfMonth = (year: number, month: number) =>
  String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-01'
const firstWeekOfYear = (year: number) =>
  weekOf(String(year).padStart(4, '0') + '-01-04')

export function analyticsRows(
  data: DailyData,
  grouping: AnalyticsGrouping,
  year: number,
  month: number,
  through: string,
): AnalyticsRow[] {
  const count = countByDay(data)
  const rests = new Set(data.daily_rest_days.map(({ day }) => day))
  function reportPeriod(start: string, length: number) {
    const { days, completed, total, percentage } = range(
      count,
      start,
      length,
      through,
    )
    return {
      completed,
      total,
      percentage,
      restDays: days.filter(({ day }) => rests.has(day)).length,
    }
  }
  if (grouping === 'daily') {
    const start = firstOfMonth(year, month)
    return range(count, start, monthLength(start), through)
      .days.map(({ day, ...stats }) => ({
        start: day,
        end: day,
        restDays: Number(rests.has(day)),
        ...stats,
      }))
      .reverse()
  }

  if (grouping === 'monthly') {
    return Array.from({ length: 12 }, (_, index) => {
      const start = firstOfMonth(year, index + 1)
      const length = monthLength(start)
      return {
        ...reportPeriod(start, length),
        start,
        end: shift(start, length - 1),
      }
    })
  }

  const firstWeek = firstWeekOfYear(year)
  const nextYear = firstWeekOfYear(year + 1)
  const weeks: AnalyticsRow[] = []
  for (
    let start = firstWeek;
    start < nextYear && start <= through;
    start = shift(start, 7)
  ) {
    weeks.push({
      ...reportPeriod(start, 7),
      start,
      end: shift(start, 6),
      week: weeks.length + 1,
    })
  }
  return weeks.reverse()
}
