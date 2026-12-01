import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  BarChart3,
  Bell,
  CalendarDays,
  CheckCheck,
  ChevronsUpDown,
  CircleHelp,
  ClipboardList,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Ellipsis,
  Moon,
  Search,
  Settings as SettingsIcon,
  Sun,
  Target,
  Timer,
} from 'lucide-react'
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import { Dashboard } from './dashboard'
import { DailyTracker } from './daily-tracker'
import { Tasks, TaskEditor } from './tasks'
import { GoalsAndHabits } from './goals-habits'
import { Analytics } from './analytics'
import { Schedule } from './schedule'
import { FocusPage } from './focus'
import { Settings } from './account'
import { useStore } from './store'
import { dateLabel, today, type Task } from './model'
import { Button, Empty, IconButton, Logo, Modal, initials } from './ui'

const nav = [
  { path: '', label: 'Overview', Icon: LayoutDashboard },
  { path: 'tasks', label: 'My tasks', Icon: ClipboardList },
  { path: 'daily', label: 'Daily tracker', Icon: ListChecks },
  { path: 'goals-habits', label: 'Goals & habits', Icon: Target },
  { path: 'analytics', label: 'Analytics', Icon: BarChart3 },
  { path: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { path: 'focus', label: 'Focus mode', Icon: Timer },
]
const phonePaths = ['', 'daily', 'calendar', 'analytics']
const phoneTabs = phonePaths.map((path) =>
  nav.find((item) => item.path === path)!,
)
const phoneMore = [
  ...nav.filter((item) => !phonePaths.includes(item.path)),
  { path: 'settings', label: 'Settings', Icon: SettingsIcon },
]
const phoneQuery =
  '(max-width: 710px), (max-height: 480px) and (pointer: coarse)'
const workspacePath = (path: string) => (path ? '/app/' + path : '/app')

export function Workspace({
  theme,
  setTheme,
}: {
  theme: string
  setTheme: (value: string) => void
}) {
  const {
    data,
    demo,
    session,
    ready,
    loading,
    problem,
    refresh,
    save,
    logout,
  } = useStore()
  const [task, setTask] = useState<Task | null>()
  const [search, setSearch] = useState(false),
    [query, setQuery] = useState('')
  const [bell, setBell] = useState(false),
    [profile, setProfile] = useState(false),
    [moreOpen, setMoreOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const name =
    data.profiles[0]?.name ??
    (demo
      ? 'My workspace'
      : session?.user.user_metadata?.name ||
        session?.user.email?.split('@')[0] ||
        'My workspace')
  const label =
    nav.find((n) => workspacePath(n.path) === location.pathname)?.label ??
    'Settings'
  const inPhoneTab = phoneTabs.some(
    (tab) => workspacePath(tab.path) === location.pathname,
  )
  const dueTasks = data.tasks.filter(
    (t) => t.due && t.due <= today() && t.status !== 'done',
  )
  const dueMilestones = data.milestones.filter(
    (m) => !m.done && m.due && m.due <= today(),
  )
  const reminders = data.profiles[0]?.reminders ?? true
  const notifications = data.notifications.filter(
    (n) => !n.remind_on || n.remind_on <= today(),
  )
  const unread = notifications.filter((n) => !n.read).length
  const count =
    unread + (reminders ? dueTasks.length + dueMilestones.length : 0)
  const results = data.tasks
    .filter((t) => t.title.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 7)
  const resultGoals = data.goals
    .filter((g) => g.title.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 3)
  const resultHabits = data.habits
    .filter((h) => h.title.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 3)
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setMoreOpen(false)
        setSearch(true)
        setQuery('')
      }
      if (event.key === 'Escape') {
        setBell(false)
        setProfile(false)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  useEffect(() => {
    if (search) searchRef.current?.focus()
  }, [search])
  useEffect(() => {
    setMoreOpen(false)
    if (window.matchMedia?.(phoneQuery).matches) window.scrollTo(0, 0)
  }, [location.pathname])
  useEffect(() => {
    const phone = window.matchMedia?.(phoneQuery)
    function closeAfterResize(event: MediaQueryListEvent) {
      if (!event.matches) setMoreOpen(false)
    }
    phone?.addEventListener?.('change', closeAfterResize)
    return () => phone?.removeEventListener?.('change', closeAfterResize)
  }, [])
  if (!ready && !demo)
    return (
      <div className="app-loading">
        <Logo />
        <div className="skeleton" />
      </div>
    )
  if (!demo && !session)
    return (
      <Navigate
        to="/login"
        replace
        state={{ returnTo: location.pathname + location.search }}
      />
    )
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Logo />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Workspace">
          {nav.map(({ path, label, Icon }) => (
            <NavLink end={!path} key={path} to={workspacePath(path)}>
              <Icon size={19} strokeWidth={1.8} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="nav-label settings-label">PREFERENCES</div>
        <nav aria-label="Preferences">
          <NavLink to="/app/settings">
            <SettingsIcon size={19} strokeWidth={1.8} />
            Settings
          </NavLink>
        </nav>
        <div className="sidebar-bottom">
          {demo && (
            <div className="demo-note">
              <span className="tile-icon purple">
                <Activity size={18} />
              </span>
              <div>
                <strong>Local workspace</strong>
                <span>Saved in this browser</span>
              </div>
              <Link to="/" aria-label="About ProgressFlow">
                <CircleHelp size={17} />
              </Link>
            </div>
          )}
          <Link to="/app/settings" className="sidebar-profile">
            <span className="avatar">{initials(name)}</span>
            <span>
              <strong>{name}</strong>
              <small>{demo ? 'Personal workspace' : 'My account'}</small>
            </span>
            <ChevronsUpDown size={15} />
          </Link>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="top-left">
            <span className="breadcrumb">
              <span>Workspace</span>
              <i>/</i>
              <strong>{label}</strong>
            </span>
          </div>
          <div className="top-actions">
            <button
              className="top-search"
              aria-label="Search workspace"
              onClick={() => {
                setQuery('')
                setSearch(true)
              }}
            >
              <Search size={17} />
              <span>Search anything…</span>
              <kbd>Ctrl K</kbd>
            </button>
            <IconButton
              icon={theme === 'dark' ? Sun : Moon}
              label={
                theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
              }
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            />
            <div className="popover-anchor">
              <div className="bell-icon">
                <IconButton
                  icon={Bell}
                  label={'Notifications' + (count ? ' (' + count + ')' : '')}
                  aria-expanded={bell}
                  onClick={() => {
                    setBell(!bell)
                    setProfile(false)
                  }}
                />
                {count > 0 && <i />}
              </div>
              {bell && (
                <div className="popover notification-popover">
                  <div className="popover-head">
                    <h2>Notifications</h2>
                    {unread > 0 && (
                      <IconButton
                        icon={CheckCheck}
                        label="Mark all notifications read"
                        onClick={() =>
                          void Promise.all(
                            notifications
                              .filter((n) => !n.read)
                              .map((n) =>
                                save('notifications', { ...n, read: true }),
                              ),
                          )
                        }
                      />
                    )}
                  </div>
                  {reminders &&
                    dueTasks.map((t) => (
                      <button
                        key={t.id}
                        className="notification-row"
                        onClick={() => {
                          setBell(false)
                          setTask(t)
                        }}
                      >
                        <strong>
                          {t.due === today() ? 'Due today' : 'Overdue task'}
                        </strong>
                        <span>
                          {t.title} · {dateLabel(t.due)}
                        </span>
                      </button>
                    ))}
                  {reminders &&
                    dueMilestones.map((m) => (
                      <Link
                        key={m.id}
                        to="/app/goals-habits"
                        className="notification-row"
                        onClick={() => setBell(false)}
                      >
                        <strong>
                          {m.due === today()
                            ? 'Milestone due today'
                            : 'Overdue milestone'}
                        </strong>
                        <span>
                          {m.title} · {dateLabel(m.due)}
                        </span>
                      </Link>
                    ))}
                  {notifications
                    .sort((a, b) => b.created_at.localeCompare(a.created_at))
                    .map((n) => (
                      <button
                        className={
                          'notification-row ' + (n.read ? '' : 'unread')
                        }
                        key={n.id}
                        onClick={() =>
                          void save('notifications', { ...n, read: !n.read })
                        }
                      >
                        <strong>{n.title}</strong>
                        <span>{n.detail}</span>
                      </button>
                    ))}
                  {!count && !notifications.length && (
                    <Empty
                      title="You’re all caught up"
                      detail="Reminders will appear here."
                    />
                  )}
                </div>
              )}
            </div>
            <div className="top-divider" />
            <div className="popover-anchor">
              <button
                className="avatar top-avatar"
                aria-expanded={profile}
                aria-label="Account menu"
                onClick={() => {
                  setProfile(!profile)
                  setBell(false)
                }}
              >
                {initials(name)}
              </button>
              {profile && (
                <div className="popover account-popover">
                  <div className="popover-head">
                    <h2>{name}</h2>
                  </div>
                  <Link to="/app/settings" onClick={() => setProfile(false)}>
                    <SettingsIcon size={17} /> Profile & settings
                  </Link>
                  <button
                    onClick={async () => {
                      if (await logout())
                        navigate(demo ? '/' : '/login', { replace: true })
                    }}
                  >
                    <LogOut size={17} />
                    {demo ? 'Close workspace' : 'Sign out'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="content" id="main">
          {problem && (
            <div className="offline-banner" role="status">
              <span>{problem}</span>
              <Button onClick={() => void refresh()}>Retry sync</Button>
            </div>
          )}
          {loading && data.tasks.length === 0 && data.profiles.length === 0 ? (
            <div className="loading-layout" aria-label="Loading workspace">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="metric-grid">
                {[0, 1, 2, 3].map((i) => (
                  <div className="skeleton" key={i} />
                ))}
              </div>
            </div>
          ) : (
            <Routes>
              <Route
                index
                element={
                  <Dashboard
                    name={name === 'My workspace' ? '' : name}
                    onNew={() => setTask(null)}
                    onTask={setTask}
                  />
                }
              />
              <Route
                path="tasks"
                element={<Tasks onNew={() => setTask(null)} onTask={setTask} />}
              />
              <Route path="daily" element={<DailyTracker />} />
              <Route path="goals-habits" element={<GoalsAndHabits />} />
              <Route
                path="goals"
                element={<Navigate to="/app/goals-habits" replace />}
              />
              <Route
                path="habits"
                element={
                  <Navigate to="/app/goals-habits?view=habits" replace />
                }
              />
              <Route path="analytics" element={<Analytics />} />
              <Route path="calendar" element={<Schedule onTask={setTask} />} />
              <Route path="focus" element={null} />
              <Route
                path="settings"
                element={
                  <Settings name={name} theme={theme} setTheme={setTheme} />
                }
              />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Routes>
          )}
          <div hidden={location.pathname.replace(/\/$/, '') !== '/app/focus'}>
            <FocusPage key={demo ? 'demo' : session?.user.id} />
          </div>
        </main>
      </div>
      <nav className="phone-nav print-hide" aria-label="Phone navigation">
        {phoneTabs.map(({ path, label, Icon }) => (
          <NavLink
            key={path}
            to={workspacePath(path)}
            end={!path}
            aria-label={label}
          >
            <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
            <span>{path === 'daily' ? 'Daily' : label}</span>
          </NavLink>
        ))}
        <button
          ref={moreButton}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          data-active={!inPhoneTab || moreOpen ? 'true' : undefined}
          onClick={() => {
            setBell(false)
            setProfile(false)
            setMoreOpen(true)
          }}
        >
          <Ellipsis size={22} strokeWidth={1.8} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
      {moreOpen && (
        <Modal
          title="More sections"
          onClose={() => {
            setMoreOpen(false)
            requestAnimationFrame(() =>
              moreButton.current?.focus({ preventScroll: true }),
            )
          }}
        >
          <nav className="phone-more-links" aria-label="More sections">
            {phoneMore.map(({ path, label, Icon }) => (
              <NavLink
                key={path}
                to={workspacePath(path)}
                onClick={() => setMoreOpen(false)}
              >
                <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>
        </Modal>
      )}
      {task !== undefined && (
        <TaskEditor
          key={task?.id ?? 'new'}
          task={task}
          onClose={() => setTask(undefined)}
        />
      )}
      {search && (
        <Modal
          title="Search workspace"
          description="Find tasks, goals, and habits."
          onClose={() => setSearch(false)}
        >
          <div className="search-field search-modal-input">
            <Search size={17} />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search workspace"
              placeholder="Type a title…"
            />
          </div>
          <div className="search-results">
            {query.trim() &&
              results.map((t) => (
                <button
                  className="notification-row"
                  key={t.id}
                  onClick={() => {
                    setSearch(false)
                    setTask(t)
                  }}
                >
                  <strong>{t.title}</strong>
                  <span>Task · {t.category}</span>
                </button>
              ))}
            {query.trim() &&
              resultGoals.map((g) => (
                <Link
                  className="notification-row"
                  to="/app/goals-habits"
                  key={g.id}
                  onClick={() => setSearch(false)}
                >
                  <strong>{g.title}</strong>
                  <span>Goal · {g.category}</span>
                </Link>
              ))}
            {query.trim() &&
              resultHabits.map((h) => (
                <Link
                  className="notification-row"
                  to="/app/goals-habits?view=habits"
                  key={h.id}
                  onClick={() => setSearch(false)}
                >
                  <strong>{h.title}</strong>
                  <span>Habit</span>
                </Link>
              ))}
            {query.trim() &&
              !results.length &&
              !resultGoals.length &&
              !resultHabits.length && (
                <Empty title="No results" detail="Try another search term." />
              )}
          </div>
        </Modal>
      )}
    </div>
  )
}
