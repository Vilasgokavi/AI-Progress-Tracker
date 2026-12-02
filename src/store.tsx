import { createClient, type Session } from '@supabase/supabase-js'
import { isRestDay, upgradeDailyChecklist } from './daily-progress'
import {
  clearCheck, isCheckStorageKey, keepCheck, pendingChecks, sameCheck, syncCheck,
  type PendingCheck,
} from './checklist-sync'
import { clearRecoveryCopies, keepRecoveryCopy } from './device-backup'
import { removeSampleData } from './sample-cleanup'
import { planWorkspaceRestore } from './workspace-backup'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  dateOf,
  empty,
  iso,
  id,
  tables,
  today,
  type DailyRoutine,
  type DailyRestDay,
  type DailyScheduleChange,
  type DailyTask,
  type Data,
  type Table,
  type Goal,
  type Task,
  type Status,
} from './model'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const client =
  url && key && !url.includes('YOUR_PROJECT') ? createClient(url, key) : null

export async function requireSignupEmailConfirmation() {
  const response = await fetch(new URL('auth/v1/settings', url.replace(/\/?$/, '/')), {
    headers: { apikey: key },
    cache: 'no-store',
  })
  if (!response.ok)
    throw new Error('Could not check email verification settings. Try again.')
  const settings = await response.json()
  if (settings?.mailer_autoconfirm !== false)
    throw new Error('Signup needs email verification enabled. Contact the site owner.')
}

const LEGACY_WORKSPACE = 'progressflow.demo.v1'
const CACHE = 'progressflow.account.v1.'
export const signupEmailKey = 'progressflow.pending-signup-email'
export const resetEmailKey = 'progressflow.pending-reset-email'
const recoveryKey = 'progressflow.password-recovery-session'

function recoverySessionId(session: Session) {
  try {
    // The session ID stays the same when Supabase refreshes the access token.
    const payload = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(payload))
    return typeof claims.session_id === 'string' ? claims.session_id : null
  } catch {
    return null
  }
}
type DailyRoutineChange = Partial<Pick<DailyRoutine, 'title' | 'ends_on'>>
export const errorText = (error: unknown) =>
  typeof error === 'object' && error && 'message' in error
    ? String(error.message)
    : 'Something went wrong. Please try again.'
function read(key: string, fallback: () => Data) {
  try {
    const value = localStorage.getItem(key)
    if (!value) return fallback()
    const { sampleDataRemoved, ...stored } = JSON.parse(
      value,
    ) as Partial<Data> & { sampleDataRemoved?: boolean }
    const result = { ...empty, ...stored }
    if (key !== LEGACY_WORKSPACE) return result
    const cleaned = sampleDataRemoved ? result : removeSampleData(result)
    return Array.isArray(stored.daily_routines)
      ? cleaned
      : upgradeDailyChecklist({ ...cleaned, daily_routines: [] }, today())
  } catch {
    return fallback()
  }
}

export function previousBrowserWorkspace() {
  const data = read(LEGACY_WORKSPACE, () => empty)
  return tables.some((table) => data[table]?.length) ? data : undefined
}

function write(key: string, value: Data) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}
type Store = {
  data: Data
  session: Session | null
  ready: boolean
  loading: boolean
  problem: string
  recovery: boolean
  lastSync: number | undefined
  checklistChanges: PendingCheck[]
  discardCheck: (key: string) => void
  retrySync: () => void
  refresh: () => Promise<void>
  logout: (scope?: 'local' | 'global') => Promise<boolean>
  endRecovery: () => void
  save: <K extends Table>(table: K, row: Data[K][number], previous?: Data[K][number]) => Promise<boolean>
  addDailyRoutines: (tasks: DailyRoutine[]) => Promise<boolean>
  updateDailyRoutine: (
    routine: DailyRoutine,
    change: DailyRoutineChange,
  ) => Promise<boolean>
  changeDailySchedule: (
    id: string,
    title: string,
    change: DailyScheduleChange,
  ) => Promise<boolean>
  setRestDay: (day: string, planned: boolean) => Promise<boolean>
  restoreWorkspace: (backup: Data) => Promise<number | null>
  setDailyTaskDone: (task: DailyTask, done: boolean) => Promise<boolean>
  remove: (table: Table, id: string) => Promise<boolean>
  notify: (text: string) => void
  changeStatus: (task: Task, status: Status) => Promise<boolean>
  incrementGoal: (goal: Goal) => Promise<boolean>
}
const Context = createContext<Store | null>(null)
export function useStore() {
  const v = useContext(Context)
  if (!v) throw new Error('Missing workspace provider')
  return v
}

export function Provider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!client)
  const [recovery, setRecovery] = useState(false)
  const [remote, setRemote] = useState<{ owner: string; data: Data }>()
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState('')
  const [synced, setSynced] = useState<{ owner: string; time: number }>()
  const [outbox, setOutbox] = useState<{ owner: string; changes: PendingCheck[] }>()
  const [notice, setNotice] = useState({ text: '', key: 0 })
  const notify = useCallback(
    (text: string) => setNotice((value) => ({ text, key: value.key + 1 })),
    [],
  )
  const owner = recovery ? undefined : session?.user.id
  const data = remote?.owner === owner && remote ? remote.data : empty
  const checklistChanges = outbox && outbox.owner === owner ? outbox.changes : []
  const refreshVersion = useRef(0)
  const refreshSoon = useRef<() => void>(() => {})
  const flushingOwner = useRef<string>()
  const initializedRoutineOwner = useRef<string>()
  const activeOwner = useRef(owner)
  activeOwner.current = owner

  useEffect(() => {
    sessionStorage.removeItem('progressflow.demo')
    if (!client) return
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, value) => {
      const next = value?.user.is_anonymous ? null : value
      setSession(next)
      setReady(true)
      if (next) {
        const id = recoverySessionId(next)
        if (event === 'PASSWORD_RECOVERY') {
          if (id) localStorage.setItem(recoveryKey, id)
          sessionStorage.removeItem(resetEmailKey)
          setRecovery(true)
        } else if (id) {
          setRecovery(localStorage.getItem(recoveryKey) === id)
        }
      }
      if (event === 'SIGNED_OUT') {
        setRemote(undefined)
        setSynced(undefined)
        setRecovery(false)
        localStorage.removeItem(recoveryKey)
      }
    })
    return () => subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!notice.text) return
    const timeout = setTimeout(
      () => setNotice((value) => ({ ...value, text: '' })),
      4200,
    )
    return () => clearTimeout(timeout)
  }, [notice])
  const refresh = useCallback(async () => {
    if (!client || !owner) return
    const db = client
    const version = ++refreshVersion.current
    try {
      if (initializedRoutineOwner.current !== owner) {
        const { error } = await db.rpc('initialize_daily_routines', {
          from_day: today(),
        })
        if (error) throw error
        if (activeOwner.current !== owner) return
        initializedRoutineOwner.current = owner
      }
      const entries = await Promise.all(
        tables.map(async (table) => {
          const rows: unknown[] = []
          let cursor = ''
          for (;;) {
            const page = db.from(table).select('*').eq('user_id', owner).order('id').limit(500)
            const { data, error } = await (cursor ? page.gt('id', cursor) : page)
            if (error) throw error
            rows.push(...data)
            if (data.length < 500) break
            cursor = String(data.at(-1)?.id)
          }
          return [table, rows]
        }),
      )
      const next = Object.fromEntries(entries) as Data
      if (version !== refreshVersion.current || activeOwner.current !== owner)
        return
      const cached = read(CACHE + owner, () => empty)
      if (tables.some((table) => {
        const ids = new Set(next[table].map((row) => row.id))
        return cached[table].some((row) => !ids.has(row.id))
      })) keepRecoveryCopy(owner, cached, 'before-delete')
      setRemote({ owner, data: next })
      write(CACHE + owner, next)
      keepRecoveryCopy(owner, next, 'daily')
      setSynced({ owner, time: Date.now() })
      setProblem('')
    } catch (error) {
      if (version === refreshVersion.current && activeOwner.current === owner)
        setProblem(errorText(error))
    }
  }, [owner])
  const update = useCallback((fn: (previous: Data) => Data) => {
    if (owner && activeOwner.current === owner) {
      refreshVersion.current++
      setRemote((value) => {
        if (value?.owner !== owner) return value
        const next = fn(value.data)
        write(CACHE + owner, next)
        return { owner, data: next }
      })
      refreshSoon.current()
    }
  }, [owner])
  const flushChecks = useCallback(async () => {
    if (!client || !owner || !navigator.onLine || flushingOwner.current === owner) return
    const db = client
    const populate = () => {
      if (activeOwner.current === owner) setOutbox({ owner, changes: pendingChecks(owner) })
    }
    const flush = async () => {
      for (const change of pendingChecks(owner)) {
        if (activeOwner.current !== owner || !navigator.onLine) break
        if (change.error) continue
        let result
        try {
          result = await syncCheck(db, owner, change, () => activeOwner.current === owner)
        } catch {
          break
        }
        if ('retry' in result) {
          if (result.retry) break
          keepCheck(owner, { ...change, error: result.message })
          continue
        }
        const recorded = result.record
        clearCheck(owner, change.key)
        update((previous) => ({
          ...previous,
          daily_tasks: [
            ...previous.daily_tasks.filter((entry) => !sameCheck(change.task, entry)),
            recorded,
          ],
        }))
      }
    }
    flushingOwner.current = owner
    try {
      if (navigator.locks) await navigator.locks.request('progressflow-checklist-' + owner, flush)
      else await flush()
    } catch {
      // A failed write keeps the queued check on the device for the next retry.
    } finally {
      if (flushingOwner.current === owner) flushingOwner.current = undefined
      populate()
    }
  }, [owner, update])

  useEffect(() => {
    if (!client || !owner) return
    const db = client
    let debounce: ReturnType<typeof setTimeout>
    let live = true
    const cached = read(CACHE + owner, () => empty)
    setProblem('')
    setRemote({ owner, data: cached })
    setOutbox({ owner, changes: pendingChecks(owner) })
    setLoading(true)
    void refresh().finally(() => {
      if (live) setLoading(false)
    })
    const catchUp = () => {
      void refresh()
      void flushChecks()
    }
    const resync = () => {
      if (live) {
        clearTimeout(debounce)
        debounce = setTimeout(catchUp, 200)
      }
    }
    refreshSoon.current = resync
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) resync()
    }, 30_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') resync()
    }
    const onStorage = (event: StorageEvent) => {
      if (!isCheckStorageKey(owner, event.key)) return
      setOutbox({ owner, changes: pendingChecks(owner) })
      resync()
    }
    void flushChecks()
    const channel = db
      .channel('workspace-' + owner, { config: { private: true } })
      .on('broadcast', { event: 'change' }, resync)
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') resync()
    })
    window.addEventListener('online', resync)
    window.addEventListener('focus', resync)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      live = false
      clearTimeout(debounce)
      window.clearInterval(timer)
      refreshSoon.current = () => {}
      window.removeEventListener('online', resync)
      window.removeEventListener('focus', resync)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisible)
      void db.removeChannel(channel)
    }
  }, [owner, refresh, flushChecks])
  async function save<K extends Table>(table: K, row: Data[K][number], previous?: Data[K][number]) {
    try {
      if (!client || !owner) throw new Error('Sign in to save changes.')
      if (previous) {
        const values = row as Data[K][number] & Record<string, unknown>
        const before = previous as Data[K][number] & Record<string, unknown>
        const fields = Object.keys(row).filter((key) =>
          key !== 'id' && key !== 'user_id' &&
          JSON.stringify(values[key]) !== JSON.stringify(before[key]),
        )
        if (!fields.length) return true
        let query = client.from(table)
          .update(Object.fromEntries(fields.map((key) => [key, values[key]])))
          .eq('id', row.id).eq('user_id', owner)
        for (const key of fields) {
          const value = before[key]
          query = value == null ? query.is(key, null)
            : query.eq(key, Array.isArray(value) ? '{' + value.join(',') + '}' : value)
        }
        const { data: saved, error } = await query.select().maybeSingle()
        if (error) throw error
        if (!saved) {
          refreshSoon.current()
          throw new Error('This record changed on another device. Your edits are still in the form. Review the latest version before trying again.')
        }
        update((current) => ({
          ...current,
          [table]: current[table].map((item) => item.id === row.id ? saved : item),
        }))
        return true
      }
      const query = client
        .from(table)
        .upsert(
          { ...row, user_id: owner },
          table === 'habit_checks'
            ? { onConflict: 'habit_id,day', ignoreDuplicates: true }
            : {},
        )
      const { data, error } = await query.select().maybeSingle()
      if (error) throw error
      let saved: Data[K][number]
      if (data) saved = data as Data[K][number]
      else if (
        table === 'habit_checks' &&
        'habit_id' in row &&
        'day' in row
      ) {
        const existing = await client
          .from(table)
          .select('*')
          .eq('user_id', owner)
          .eq('habit_id', row.habit_id)
          .eq('day', row.day)
          .single()
        if (existing.error) throw existing.error
        saved = existing.data as Data[K][number]
      } else throw new Error('The record could not be saved.')
      update((previous) => ({
        ...previous,
        [table]: [
          ...previous[table].filter(
            (item) =>
              item.id !== row.id &&
              item.id !== saved.id &&
              !(
                table === 'habit_checks' &&
                'habit_id' in item &&
                'habit_id' in saved &&
                item.habit_id === saved.habit_id &&
                item.day === saved.day
              ),
          ),
          saved,
        ],
      }))
      return true
    } catch (error) {
      notify(errorText(error))
      return false
    }
  }
  async function addDailyRoutines(tasks: DailyRoutine[]) {
    try {
      if (!client || !owner) throw new Error('Sign in to save changes.')
      const { error, data: inserted } = await client
        .from('daily_routines')
        .upsert(
          tasks.map((task) => ({ ...task, user_id: owner })),
          { ignoreDuplicates: true },
        )
        .select()
      if (error) throw error
      if (inserted.length !== tasks.length) {
        await refresh()
        return true
      }
      update((previous) => {
        const existing = new Set(previous.daily_routines.map((task) => task.id))
        return {
          ...previous,
          daily_routines: [
            ...previous.daily_routines,
            ...tasks.filter((task) => !existing.has(task.id)),
          ],
        }
      })
      return true
    } catch (error) {
      notify(errorText(error))
      return false
    }
  }
  async function updateDailyRoutine(routine: DailyRoutine, change: DailyRoutineChange) {
    return save('daily_routines', { ...routine, ...change }, routine)
  }
  async function changeDailySchedule(
    id: string,
    title: string,
    change: DailyScheduleChange,
  ) {
    try {
      if (!client || !owner) throw new Error('Sign in to save changes.')
      const { data, error } = await client
        .rpc('change_daily_schedule', {
          routine_key: id,
          task_title: title,
          effective_on: change.from,
          weekdays: change.days,
        })
        .single()
      if (error) throw error
      const updated = data as DailyRoutine
      update((previous) => ({
        ...previous,
        daily_routines: previous.daily_routines.map((routine) =>
          routine.id === id ? updated : routine,
        ),
      }))
      return true
    } catch (error) {
      notify(errorText(error))
      return false
    }
  }
  async function setRestDay(day: string, planned: boolean) {
    try {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || iso(dateOf(day)) !== day)
        throw new Error('Choose a valid date.')
      if (planned && data.daily_tasks.some((task) => task.day === day && task.done))
        throw new Error('This date already has completed checklist tasks.')
      if (!client || !owner) throw new Error('Sign in to save changes.')
      if (!planned) keepRecoveryCopy(owner, data, 'before-delete')
      const { data: records, error } = await client.rpc(
        'set_daily_rest_day',
        {
          rest_date: day,
          planned,
        },
      )
      if (error) throw error
      const restDay = records?.[0] as DailyRestDay | undefined
      if (planned && !restDay)
        throw new Error('The rest day could not be saved.')
      update((previous) => ({
        ...previous,
        daily_rest_days: [
          ...previous.daily_rest_days.filter((rest) => rest.day !== day),
          ...(restDay ? [restDay] : []),
        ],
      }))
      return true
    } catch (error) {
      notify(errorText(error))
      return false
    }
  }
  async function restoreWorkspace(backup: Data) {
    try {
      if (!client || !owner)
        throw new Error('Sign in to restore your workspace.')
      const plan = planWorkspaceRestore(data, backup)
      if (!plan.count) return 0
      const { data: restored, error } = await client.rpc(
        'restore_progressflow_workspace',
        {
          backup: plan.added,
        },
      )
      if (error) throw error
      await refresh()
      return Number(restored)
    } catch (error) {
      notify(errorText(error))
      return null
    }
  }
  async function setDailyTaskDone(task: DailyTask, done: boolean) {
    if (isRestDay(data, task.day)) {
      notify('This date is a rest day.')
      return false
    }
    try {
      if (!client || !owner) throw new Error('Sign in to save changes.')
      if (pendingChecks(owner).some((entry) => sameCheck(task, entry.task))) return false
      const recorded = data.daily_tasks.find((entry) => sameCheck(task, entry))
      keepCheck(owner, { key: id(), task, done, expected: recorded?.done ?? null })
      setOutbox({ owner, changes: pendingChecks(owner) })
      await flushChecks()
      refreshSoon.current()
      return true
    } catch (error) {
      notify(errorText(error))
      return false
    }
  }
  function discardCheck(key: string) {
    if (!owner || !pendingChecks(owner).some((entry) => entry.key === key && entry.error)) return
    try {
      clearCheck(owner, key)
      setOutbox({ owner, changes: pendingChecks(owner) })
    } catch (error) {
      notify(errorText(error))
    }
  }
  async function remove(table: Table, id: string) {
    try {
      if (!client || !owner) throw new Error('Sign in to save changes.')
      keepRecoveryCopy(owner, data, 'before-delete')
      const { error } = await client
        .from(table)
        .delete()
        .eq('id', id)
        .eq('user_id', owner)
      if (error) throw error
      update((previous) => {
        const next = {
          ...previous,
          [table]: previous[table].filter((item) => item.id !== id),
        }
        if (table === 'tasks')
          next.subtasks = next.subtasks.filter((item) => item.task_id !== id)
        if (table === 'goals')
          next.milestones = next.milestones.filter(
            (item) => item.goal_id !== id,
          )
        if (table === 'habits')
          next.habit_checks = next.habit_checks.filter(
            (item) => item.habit_id !== id,
          )
        return next
      })
      return true
    } catch (error) {
      notify(errorText(error))
      return false
    }
  }
  async function logout(scope: 'local' | 'global' = 'local') {
    if (client) {
      const { error } = await client.auth.signOut({ scope })
      if (error && (scope === 'global' || (await client.auth.getSession()).data.session)) {
        notify(error.message)
        return false
      }
      if (session) {
        localStorage.removeItem(CACHE + session.user.id)
        clearRecoveryCopies(session.user.id)
      }
    }
    sessionStorage.removeItem(signupEmailKey)
    sessionStorage.removeItem(resetEmailKey)
    return true
  }
  function endRecovery() {
    setRecovery(false)
    localStorage.removeItem(recoveryKey)
  }
  async function changeStatus(task: Task, status: Status) {
    if (task.status === status) return true
    const ok = await save('tasks', {
      ...task,
      status,
      completed_at: status === 'done' ? new Date().toISOString() : null,
    }, task)
    if (ok)
      notify(
        status === 'done'
          ? 'Task completed'
          : 'Task moved to ' + (status === 'doing' ? 'In progress' : 'To do'),
      )
    return ok
  }
  async function incrementGoal(goal: Goal) {
    if (!client || !owner) return false
    const { data, error } = await client
      .rpc('log_goal_progress', { goal_id: goal.id })
      .maybeSingle()
    if (error || !data) {
      notify(error ? errorText(error) : 'This goal could not be found.')
      return false
    }
    const updated = data as Goal
    update((previous) => ({
      ...previous,
      goals: previous.goals.map((item) =>
        item.id === goal.id ? updated : item,
      ),
    }))
    notify(
      updated.current >= updated.target ? 'Goal achieved!' : 'Progress logged',
    )
    return true
  }
  return (
    <Context.Provider
      value={{
        data,
        session,
        ready,
        loading,
        problem,
        recovery,
        lastSync: synced?.owner === owner ? synced?.time : undefined,
        checklistChanges,
        discardCheck,
        retrySync: () => refreshSoon.current(),
        refresh,
        logout,
        endRecovery,
        save,
        addDailyRoutines,
        updateDailyRoutine,
        changeDailySchedule,
        setRestDay,
        restoreWorkspace,
        setDailyTaskDone,
        remove,
        notify,
        changeStatus,
        incrementGoal,
      }}
    >
      {children}
      {notice.text && (
        <div className="toast" role="status" key={notice.key}>
          <span className="toast-dot" />
          {notice.text}
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice((value) => ({ ...value, text: '' }))}
          >
            ×
          </button>
        </div>
      )}
    </Context.Provider>
  )
}
