import { z } from 'zod'
import { upgradeDailyChecklist } from './daily-progress'
import {
  categories,
  dateOf,
  iso,
  tables,
  today,
  type Data,
  type Table,
} from './model'

const identifier = z.string().min(1).max(200)
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => iso(dateOf(value)) === value)
const timestamp = z
  .string()
  .refine((value) => Number.isFinite(Date.parse(value)))
const title = z.string().trim().min(1).max(120)
const category = z.string().trim().min(1).max(60)
const note = z.string().max(4000)
const color = z.string().regex(/^#[0-9a-f]{6}$/i)
const weekdays = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .refine((value) => new Set(value).size === value.length)
const row = z.object({ id: identifier })
const backupSchema = z.object({
  tasks: z
    .array(
      row
        .extend({
          title,
          description: note,
          notes: note,
          category,
          priority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
          status: z.enum(['todo', 'doing', 'done']),
          due: day.nullable(),
          completed_at: timestamp.nullable(),
          created_at: timestamp,
        })
        .refine(
          (task) => (task.status === 'done') === (task.completed_at !== null),
        ),
    )
    .default([]),
  subtasks: z
    .array(
      row.extend({
        task_id: identifier,
        title,
        done: z.boolean(),
        position: z.number().int().min(0).max(2147483647),
      }),
    )
    .default([]),
  daily_tasks: z
    .array(
      row.extend({
        day,
        title,
        done: z.boolean(),
        created_at: timestamp,
        routine_id: identifier.nullish(),
      }),
    )
    .default([]),
  daily_routines: z
    .array(
      row
        .extend({
          title,
          starts_on: day,
          ends_on: day.nullable(),
          created_at: timestamp,
          schedule_changes: z
            .array(z.object({ from: day, days: weekdays }))
            .default([])
            .transform((changes) =>
              [...changes].sort((a, b) => a.from.localeCompare(b.from)),
            )
            .refine(
              (changes) =>
                new Set(changes.map(({ from }) => from)).size ===
                changes.length,
            ),
        })
        .refine(
          (routine) => !routine.ends_on || routine.ends_on >= routine.starts_on,
        ),
    )
    .default([]),
  daily_rest_days: z.array(row.extend({ day })).default([]),
  goals: z
    .array(
      row.extend({
        title,
        description: note,
        category,
        horizon: z.enum(['Short-term', 'Long-term']),
        target: z.number().finite().positive(),
        current: z.number().finite().nonnegative(),
        unit: z.string().trim().min(1).max(40),
        due: day.nullable(),
        color,
      }),
    )
    .default([]),
  milestones: z
    .array(
      row.extend({
        goal_id: identifier,
        title,
        due: day.nullable(),
        done: z.boolean(),
      }),
    )
    .default([]),
  habits: z
    .array(
      row.extend({
        title,
        description: note,
        color,
        days: weekdays,
        started: day,
      }),
    )
    .default([]),
  habit_checks: z.array(row.extend({ habit_id: identifier, day })).default([]),
  focus_sessions: z
    .array(
      row
        .extend({
          kind: z.enum(['Focus', 'Short break', 'Long break']),
          minutes: z.number().int(),
          category,
          ended_at: timestamp,
        })
        .refine(
          ({ kind, minutes }) =>
            minutes === { Focus: 25, 'Short break': 5, 'Long break': 15 }[kind],
        ),
    )
    .default([]),
  notifications: z
    .array(
      row.extend({
        title,
        detail: z.string().max(1000),
        created_at: timestamp,
        read: z.boolean(),
        remind_on: day.nullish(),
      }),
    )
    .default([]),
  categories: z.array(row.extend({ title: category })).default([]),
  profiles: z
    .array(
      row.extend({
        name: z.string().trim().min(1).max(80),
        reminders: z.boolean(),
      }),
    )
    .default([]),
})

export function parseWorkspaceBackup(text: string) {
  let raw: unknown
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  const input = z.record(z.unknown()).safeParse(raw)
  if (
    !input.success ||
    !tables.some((table) => Object.hasOwn(input.data, table))
  )
    throw new Error('Choose a ProgressFlow workspace JSON export.')
  const parsed = backupSchema.safeParse(input.data)
  if (!parsed.success) {
    const [section, index] = parsed.error.issues[0].path
    const location =
      typeof index === 'number'
        ? `${String(section)} record ${index + 1}`
        : String(section)
    throw new Error(`The backup contains invalid data in ${location}.`)
  }
  const owners = new Set<string>()
  for (const table of tables) {
    const entries = input.data[table]
    if (!Array.isArray(entries)) continue
    for (const entry of entries)
      if (typeof entry?.user_id === 'string') owners.add(entry.user_id)
  }
  const data = Object.hasOwn(input.data, 'daily_routines')
    ? parsed.data
    : upgradeDailyChecklist(parsed.data, today())
  return { data, owners }
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

async function scopedId(owner: string, table: Table, id: string) {
  const message = new TextEncoder().encode(JSON.stringify([owner, table, id]))
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', message),
  ).slice(0, 16)
  digest[6] = (digest[6] & 15) | 128
  digest[8] = (digest[8] & 63) | 128
  const hex = [...digest]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}

export async function prepareWorkspaceBackup(text: string, owner?: string) {
  const backup = parseWorkspaceBackup(text)
  const { data } = backup
  if (!owner) return data
  const fromAnotherAccount = [...backup.owners].some(
    (existing) => existing !== owner,
  )
  const ids = await Promise.all(
    tables.map(
      async (table) =>
        [
          table,
          new Map(
            await Promise.all(
              data[table].map(
                async ({ id }) =>
                  [
                    id,
                    table === 'profiles'
                      ? owner
                      : !fromAnotherAccount && uuid.test(id)
                        ? id
                        : await scopedId(owner, table, id),
                  ] as const,
              ),
            ),
          ),
        ] as const,
    ),
  )
  const byTable = new Map(ids)
  const idFor = (table: Table, id: string) => byTable.get(table)?.get(id) ?? id
  return {
    ...(Object.fromEntries(
      tables.map((table) => [
        table,
        data[table].map((item) => ({
          ...item,
          id: idFor(table, item.id),
        })),
      ]),
    ) as Data),
    subtasks: data.subtasks.map((item) => ({
      ...item,
      id: idFor('subtasks', item.id),
      task_id: idFor('tasks', item.task_id),
    })),
    milestones: data.milestones.map((item) => ({
      ...item,
      id: idFor('milestones', item.id),
      goal_id: idFor('goals', item.goal_id),
    })),
    habit_checks: data.habit_checks.map((item) => ({
      ...item,
      id: idFor('habit_checks', item.id),
      habit_id: idFor('habits', item.habit_id),
    })),
    daily_tasks: data.daily_tasks.map((item) => ({
      ...item,
      id: idFor('daily_tasks', item.id),
      routine_id: item.routine_id
        ? idFor('daily_routines', item.routine_id)
        : item.routine_id,
    })),
  }
}

function mergeRows<T extends { id: string }>(
  current: readonly T[],
  backup: readonly T[],
  key?: (row: T) => string | null,
) {
  const ids = new Set(current.map(({ id }) => id))
  const keys = new Set(current.map((row) => key?.(row)))
  return backup.filter((row) => {
    const unique = key?.(row)
    if (ids.has(row.id) || (unique != null && keys.has(unique))) return false
    ids.add(row.id)
    if (unique != null) keys.add(unique)
    return true
  })
}

export function planWorkspaceRestore(current: Data, backup: Data) {
  const daily_tasks = mergeRows(
    current.daily_tasks,
    backup.daily_tasks.filter(
      (check) =>
        !check.done ||
        !current.daily_rest_days.some((rest) => rest.day === check.day),
    ),
    (row) =>
      row.routine_id ? JSON.stringify([row.routine_id, row.day]) : null,
  )
  const finishedDays = new Set(
    [...current.daily_tasks, ...daily_tasks]
      .filter(({ done }) => done)
      .map(({ day }) => day),
  )
  const added = {
    ...(Object.fromEntries(
      tables.map((table) => [
        table,
        mergeRows<{ id: string }>(current[table], backup[table]),
      ]),
    ) as Data),
    daily_tasks,
    daily_rest_days: mergeRows(
      current.daily_rest_days,
      backup.daily_rest_days.filter(({ day }) => !finishedDays.has(day)),
      ({ day }) => day,
    ),
    habit_checks: mergeRows(current.habit_checks, backup.habit_checks, (row) =>
      JSON.stringify([row.habit_id, row.day]),
    ),
    categories: mergeRows(
      [
        ...current.categories,
        ...categories.map((title) => ({ id: title, title })),
      ],
      backup.categories,
      (row) => row.title.trim().toLowerCase(),
    ),
    profiles: current.profiles.length ? [] : backup.profiles.slice(0, 1),
  }
  const combined = Object.fromEntries(
    tables.map((table) => [table, [...current[table], ...added[table]]]),
  ) as Data
  const parentIds = (table: Table) =>
    new Set(combined[table].map(({ id }) => id))
  const taskIds = parentIds('tasks')
  const goalIds = parentIds('goals')
  const habitIds = parentIds('habits')
  const routineIds = parentIds('daily_routines')
  if (
    added.subtasks.some((row) => !taskIds.has(row.task_id)) ||
    added.milestones.some((row) => !goalIds.has(row.goal_id)) ||
    added.habit_checks.some((row) => !habitIds.has(row.habit_id)) ||
    added.daily_tasks.some(
      (row) => row.routine_id && !routineIds.has(row.routine_id),
    )
  )
    throw new Error(
      'The backup is missing a record that another item depends on.',
    )
  const count = tables.reduce((sum, table) => sum + added[table].length, 0)
  const total = tables.reduce((sum, table) => sum + backup[table].length, 0)
  return { added, combined, count, skipped: total - count }
}
