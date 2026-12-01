import { createClient, type Session } from '@supabase/supabase-js'
import {
  isRestDay,
  routineIsScheduled,
  upgradeDailyChecklist,
} from './daily-progress'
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
  tables,
  id as newId,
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

const DEMO = 'progressflow.demo.v1'
const CACHE = 'progressflow.account.v1.'
export const signupEmailKey = 'progressflow.pending-signup-email'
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
    if (key !== DEMO) return result
    const cleaned = sampleDataRemoved ? result : removeSampleData(result)
    return Array.isArray(stored.daily_routines)
      ? cleaned
      : upgradeDailyChecklist({ ...cleaned, daily_routines: [] }, today())
  } catch {
    return fallback()
  }
}
function write(key: string, value: Data) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify(
        key === DEMO ? { ...value, sampleDataRemoved: true } : value,
      ),
    )
    return true
  } catch {
    return false
  }
}
type Store = {
  data: Data
  demo: boolean
  session: Session | null
  ready: boolean
  loading: boolean
  problem: string
  recovery: boolean
  refresh: () => Promise<void>
  enterDemo: () => void
  logout: () => Promise<boolean>
  endRecovery: () => void
  save: <K extends Table>(table: K, row: Data[K][number]) => Promise<boolean>
  addDailyRoutines: (tasks: DailyRoutine[]) => Promise<boolean>
  updateDailyRoutine: (
    id: string,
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
  const [demo, setDemo] = useState(
    () => sessionStorage.getItem('progressflow.demo') === '1',
  )
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!client)
  const [recovery, setRecovery] = useState(false)
  const [remote, setRemote] = useState<{ owner: string; data: Data }>()
  const [local, setLocal] = useState(() => read(DEMO, () => empty))
  const localData = useRef(local)
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState({ text: '', key: 0 })
  const notify = useCallback(
    (text: string) => setNotice((value) => ({ text, key: value.key + 1 })),
    [],
  )
  const owner = session?.user.id
  const data = demo
    ? local
    : remote?.owner === owner && remote
      ? remote.data
      : empty
  const refreshVersion = useRef(0)
  const initializedRoutineOwner = useRef<string>()
  const activeOwner = useRef(owner)
  activeOwner.current = demo ? undefined : owner

  useEffect(() => {
    if (!client) return
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, value) => {
      setSession(value)
      setReady(true)
      if (event === 'PASSWORD_RECOVERY') {
        setRecovery(true)
        setDemo(false)
        sessionStorage.removeItem('progressflow.demo')
      }
      if (event === 'SIGNED_OUT') {
        setRemote(undefined)
        setRecovery(false)
      }
    })
    return () => subscription.unsubscribe()
  }, [])
  useEffect(() => {
    write(DEMO, local)
  }, [local])
  useEffect(() => {
    if (!notice.text) return
    const timeout = setTimeout(
      () => setNotice((value) => ({ ...value, text: '' })),
      4200,
    )
    return () => clearTimeout(timeout)
  }, [notice])
  const refresh = useCallback(async () => {
    if (!client || !owner || demo) return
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
          for (let start = 0; ; start += 500) {
            const { data, error } = await db
              .from(table)
              .select('*')
              .eq('user_id', owner)
              .order('id')
              .range(start, start + 499)
            if (error) throw error
            rows.push(...data)
            if (data.length < 500) break
          }
          return [table, rows]
        }),
      )
      const next = Object.fromEntries(entries) as Data
      if (version !== refreshVersion.current || activeOwner.current !== owner)
        return
      setRemote({ owner, data: next })
      write(CACHE + owner, next)
      setProblem('')
    } catch (error) {
      if (version === refreshVersion.current && activeOwner.current === owner)
        setProblem(errorText(error))
    }
  }, [owner, demo])

  useEffect(() => {
    if (!client || !owner || demo) return
    const db = client
    let debounce: ReturnType<typeof setTimeout>
    let live = true
    const cached = read(CACHE + owner, () => empty)
    setRemote({ owner, data: cached })
    setLoading(true)
    void refresh().finally(() => {
      if (live) setLoading(false)
    })
    const resync = () => {
      if (live) {
        clearTimeout(debounce)
        debounce = setTimeout(() => void refresh(), 200)
      }
    }
    const channel = db
      .channel('workspace-' + owner, { config: { private: true } })
      .on('broadcast', { event: 'change' }, resync)
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') resync()
    })
    window.addEventListener('online', resync)
    window.addEventListener('focus', resync)
    return () => {
      live = false
      clearTimeout(debounce)
      window.removeEventListener('online', resync)
      window.removeEventListener('focus', resync)
      void db.removeChannel(channel)
    }
  }, [owner, demo, refresh])
  function update(fn: (previous: Data) => Data) {
    if (demo) {
      localData.current = fn(localData.current)
      setLocal(localData.current)
    } else if (owner && activeOwner.current === owner) {
      refreshVersion.current++
      setRemote((value) => {
        if (value?.owner !== owner) return value
        const next = fn(value.data)
        write(CACHE + owner, next)
        return { owner, data: next }
      })
    }
  }
  async function save<K extends Table>(table: K, row: Data[K][number]) {
    try {
      let saved = row
      if (!demo) {
        if (!client || !owner) throw new Error('Sign in to save changes.')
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
      }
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
      if (!demo) {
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
  async function updateDailyRoutine(id: string, change: DailyRoutineChange) {
    try {
      if (!demo) {
        if (!client || !owner) throw new Error('Sign in to save changes.')
        const { error } = await client
          .from('daily_routines')
          .update(change)
          .eq('id', id)
          .eq('user_id', owner)
          .select('id')
          .single()
        if (error) throw error
      }
      update((previous) => ({
        ...previous,
        daily_routines: previous.daily_routines.map((task) =>
          task.id === id ? { ...task, ...change } : task,
        ),
      }))
      return true
    } catch (error) {
      notify(errorText(error))
      return false
    }
  }
  async function changeDailySchedule(
    id: string,
    title: string,
    change: DailyScheduleChange,
  ) {
    try {
      if (!demo) {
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
      } else {
        update((previous) => ({
          ...previous,
          daily_routines: previous.daily_routines.map((routine) =>
            routine.id === id
              ? {
                  ...routine,
                  title,
                  schedule_changes: [
                    ...(routine.schedule_changes ?? []).filter(
                      ({ from }) => from !== change.from,
                    ),
                    change,
                  ].sort((a, b) => a.from.localeCompare(b.from)),
                }
              : routine,
          ),
        }))
      }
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
      let restDay: DailyRestDay | undefined
      if (planned) {
        const latest = demo ? localData.current : data
        if (latest.daily_tasks.some((task) => task.day === day && task.done))
          throw new Error('This date already has completed checklist tasks.')
        restDay = latest.daily_rest_days.find((row) => row.day === day) ?? {
          id: newId(),
          day,
        }
      }
      if (!demo) {
        if (!client || !owner) throw new Error('Sign in to save changes.')
        const { data: records, error } = await client.rpc(
          'set_daily_rest_day',
          {
            rest_date: day,
            planned,
          },
        )
        if (error) throw error
        restDay = records?.[0] as DailyRestDay | undefined
        if (planned && !restDay)
          throw new Error('The rest day could not be saved.')
      }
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
      const plan = planWorkspaceRestore(demo ? localData.current : data, backup)
      if (!plan.count) return 0
      if (demo) {
        if (!write(DEMO, plan.combined))
          throw new Error(
            'The backup could not be saved to this browser. Check available storage.',
          )
        localData.current = plan.combined
        setLocal(plan.combined)
        return plan.count
      }
      if (!client || !owner)
        throw new Error('Sign in to restore your workspace.')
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
    const latest = demo ? localData.current : data
    if (isRestDay(latest, task.day)) {
      notify('This date is a rest day.')
      return false
    }
    const routineId = task.routine_id
    if (!routineId) return save('daily_tasks', { ...task, done })

    try {
      if (
        demo &&
        !latest.daily_routines.some(
          (routine) =>
            routine.id === routineId && routineIsScheduled(routine, task.day),
        )
      )
        throw new Error('This task is not scheduled for that date.')
      let recorded: DailyTask = { ...task, id: newId(), done }
      if (!demo) {
        if (!client || !owner) throw new Error('Sign in to save changes.')
        const { data, error } = await client
          .rpc('record_daily_routine_check', {
            routine_key: routineId,
            check_day: task.day,
            checked: done,
          })
          .single()
        if (error) throw error
        recorded = data as DailyTask
      }
      update((previous) => ({
        ...previous,
        daily_tasks: [
          ...previous.daily_tasks.filter(
            (entry) => entry.day !== task.day || entry.routine_id !== routineId,
          ),
          recorded,
        ],
      }))
      return true
    } catch (error) {
      notify(errorText(error))
      return false
    }
  }
  async function remove(table: Table, id: string) {
    try {
      if (!demo) {
        if (!client || !owner) throw new Error('Sign in to save changes.')
        const { error } = await client
          .from(table)
          .delete()
          .eq('id', id)
          .eq('user_id', owner)
        if (error) throw error
      }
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
  async function logout() {
    if (!demo && client) {
      const { error } = await client.auth.signOut()
      if (error) {
        notify(error.message)
        return false
      }
      if (owner) localStorage.removeItem(CACHE + owner)
    }
    setDemo(false)
    sessionStorage.removeItem('progressflow.demo')
    sessionStorage.removeItem(signupEmailKey)
    return true
  }
  function enterDemo() {
    setDemo(true)
    sessionStorage.setItem('progressflow.demo', '1')
  }
  function endRecovery() {
    setRecovery(false)
    setDemo(false)
    sessionStorage.removeItem('progressflow.demo')
  }
  async function changeStatus(task: Task, status: Status) {
    if (task.status === status) return true
    const ok = await save('tasks', {
      ...task,
      status,
      completed_at: status === 'done' ? new Date().toISOString() : null,
    })
    if (ok)
      notify(
        status === 'done'
          ? 'Task completed'
          : 'Task moved to ' + (status === 'doing' ? 'In progress' : 'To do'),
      )
    return ok
  }
  async function incrementGoal(goal: Goal) {
    if (demo) {
      update((previous) => ({
        ...previous,
        goals: previous.goals.map((item) =>
          item.id === goal.id
            ? { ...item, current: Math.min(item.target, item.current + 1) }
            : item,
        ),
      }))
      notify(
        goal.current + 1 >= goal.target ? 'Goal achieved!' : 'Progress logged',
      )
      return true
    }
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
        demo,
        session,
        ready,
        loading,
        problem,
        recovery,
        refresh,
        enterDemo,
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
