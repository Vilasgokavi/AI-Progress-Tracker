import type { Data } from './model'

const taskTitles = [
  'Ship onboarding wireframes',
  'Read 20 pages',
  'Review TypeScript notes',
  'Send project update',
  'Plan weekend workout',
  'Organize design references',
  'Update portfolio case study',
  'Practice API integration',
  'Write project outline',
  'Morning workout',
  'Review weekly priorities',
  'Finish React module',
  'Prep for stand-up',
  'Draft user interviews',
  'Read design chapter',
  'Organize reading list',
  'Set November goals',
  'Record workout routine',
  'Update notes',
  'Make study plan',
  'Clear inbox',
  'Plan portfolio outline',
]
const habitTitles = ['Read 20 minutes', 'Morning workout', 'Drink 2L water']
const goals = new Map([
  ['goal-learn', { title: 'Complete React course', current: 13, target: 20 }],
  ['goal-read', { title: 'Read 12 books', current: 9, target: 12 }],
  ['goal-gym', { title: 'Build a workout routine', current: 8, target: 20 }],
])
const seedTask = new Map(
  taskTitles.map((title, index) => [
    'task-' + index,
    {
      title,
      status:
        index >= 8 ? 'done' : index === 0 || index === 3 ? 'doing' : 'todo',
    },
  ]),
)
const seedHabit = new Map(
  habitTitles.map((title, index) => ['habit-' + index, title]),
)
const seedSubtask = new Map([
  ['sub-1', { title: 'Map the sign-up flow', done: true }],
  ['sub-2', { title: 'Create the welcome screen', done: false }],
])

export function removeSampleData(data: Data): Data {
  const subtasks = data.subtasks.filter((task) => {
    const sample = seedSubtask.get(task.id)
    return !sample || sample.title !== task.title || sample.done !== task.done
  })
  const milestones = data.milestones.filter(
    (milestone) =>
      milestone.id !== 'mile-1' ||
      milestone.title !== 'Finish the hooks module' ||
      milestone.done,
  )
  const habitChecks = data.habit_checks.filter(
    (check) => !/^habit-[0-2]-\d{4}-\d{2}-\d{2}$/.test(check.id),
  )
  const tasksWithChecklist = new Set(subtasks.map((task) => task.task_id))
  const goalsWithMilestones = new Set(
    milestones.map((milestone) => milestone.goal_id),
  )
  const habitsWithCheckIns = new Set(habitChecks.map((check) => check.habit_id))

  return {
    ...data,
    tasks: data.tasks.filter((task) => {
      const sample = seedTask.get(task.id)
      return (
        !sample ||
        sample.title !== task.title ||
        sample.status !== task.status ||
        tasksWithChecklist.has(task.id) ||
        !!task.notes ||
        task.description !==
          (task.id === 'task-0'
            ? 'Finalize the key screens and prepare them for a design review.'
            : '')
      )
    }),
    subtasks,
    goals: data.goals.filter((goal) => {
      const sample = goals.get(goal.id)
      return (
        !sample ||
        sample.title !== goal.title ||
        sample.current !== goal.current ||
        sample.target !== goal.target ||
        goalsWithMilestones.has(goal.id)
      )
    }),
    milestones,
    habits: data.habits.filter(
      (habit) =>
        seedHabit.get(habit.id) !== habit.title ||
        habitsWithCheckIns.has(habit.id) ||
        !!habit.description,
    ),
    habit_checks: habitChecks,
    focus_sessions: data.focus_sessions.filter(
      (session) => !/^session-(?:[0-9]|1[0-7])-[01]$/.test(session.id),
    ),
    notifications: data.notifications.filter(
      (notification) =>
        notification.id !== 'note-1' ||
        notification.detail !== 'Ship onboarding wireframes is due today.',
    ),
    profiles: data.profiles.flatMap((profile) =>
      profile.id !== 'demo' || profile.name !== 'Alex Morgan'
        ? [profile]
        : profile.reminders
          ? []
          : [{ ...profile, name: 'My workspace' }],
    ),
  }
}
