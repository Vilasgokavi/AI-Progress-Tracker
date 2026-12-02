import type { SupabaseClient } from '@supabase/supabase-js'
import type { DailyTask } from './model'

export type PendingCheck = {
  key: string
  task: DailyTask
  done: boolean
  expected: boolean | null
  error?: string
}

const prefix = (owner: string) => 'progressflow.pending-check.' + owner + '.'
export const sameCheck = (left: DailyTask, right: DailyTask) =>
  left.day === right.day &&
  (left.routine_id ? left.routine_id === right.routine_id : left.id === right.id)

export function pendingChecks(owner: string): PendingCheck[] {
  const changes: PendingCheck[] = []
  try {
    const start = prefix(owner)
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(start)) continue
      try {
        const entry = JSON.parse(localStorage.getItem(key) ?? 'null') as PendingCheck | null
        if (entry?.task && entry.key === key.slice(start.length)) changes.push(entry)
      } catch {}
    }
  } catch {}
  return changes
}

export function keepCheck(owner: string, change: PendingCheck) {
  localStorage.setItem(prefix(owner) + change.key, JSON.stringify(change))
}

export function clearCheck(owner: string, key: string) {
  localStorage.removeItem(prefix(owner) + key)
}

export function isCheckStorageKey(owner: string, key: string | null) {
  return !key || key.startsWith(prefix(owner))
}

type CheckResult = { record: DailyTask } | { retry: true; message: string } | { retry: false; message: string }

function failed(status: number, message: string): CheckResult {
  return {
    retry: !status || status === 401 || status === 408 || status === 429 || status >= 500,
    message,
  }
}

export async function syncCheck(
  db: SupabaseClient,
  owner: string,
  change: PendingCheck,
  maySend: () => boolean,
): Promise<CheckResult> {
  const { task, expected, done } = change
  const timeout = AbortSignal.timeout(15_000)
  const lookup = db.from('daily_tasks').select('*').eq('user_id', owner)
  const { data, error, status } = await (task.routine_id
    ? lookup.eq('routine_id', task.routine_id).eq('day', task.day)
    : lookup.eq('id', task.id)
  ).abortSignal(timeout).maybeSingle()
  if (error) return failed(status, error.message)
  if (data?.done === done) return { record: data as DailyTask }
  if ((data?.done ?? null) !== expected)
    return { retry: false, message: 'The checklist changed on another device.' }
  if (!maySend()) return { retry: true, message: 'Waiting to reconnect.' }

  const write = task.routine_id
    ? db.rpc('record_daily_routine_check', {
        routine_key: task.routine_id,
        check_day: task.day,
        checked: done,
      })
    : db.from('daily_tasks').update({ done }).eq('user_id', owner)
        .eq('id', task.id).eq('done', task.done).select()
  const result = await write.abortSignal(timeout).maybeSingle()
  if (result.error) return failed(result.status, result.error.message)
  if (!result.data)
    return { retry: false, message: 'The task or its schedule changed on another device.' }
  return { record: result.data as DailyTask }
}
