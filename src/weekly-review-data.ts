import { checklistForDay, dailyProgress } from './daily-progress'
import { shift, type Data } from './model'

export function weeklyReviewData(data: Data, day: string) {
  const current = dailyProgress(data, day, day).weekly
  const previousDay = shift(day, -7)
  const previous = dailyProgress(data, previousDay, previousDay).weekly
  const byRoutine = new Map<
    string,
    { title: string; completed: number; total: number }
  >()
  for (const { day: date } of current.days) {
    for (const task of checklistForDay(data, date)) {
      if (!task.routine_id) continue
      const routine = byRoutine.get(task.routine_id) ?? {
        title: task.title,
        completed: 0,
        total: 0,
      }
      routine.completed += Number(task.done)
      routine.total += 1
      byRoutine.set(task.routine_id, routine)
    }
  }
  const routines = [...byRoutine.values()]
    .sort((a, b) => b.total - b.completed - (a.total - a.completed))
    .slice(0, 30)
  const counts = ({
    completed,
    total,
  }: {
    completed: number
    total: number
  }) => ({ completed, total })

  return {
    current,
    previous,
    localTitles: routines.map(({ title }) => title),
    payload: {
      current: counts(current),
      previous: counts(previous),
      days: current.days.map(counts),
      routines: routines.map(counts),
    },
  }
}
