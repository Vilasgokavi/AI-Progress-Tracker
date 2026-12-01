import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  Clock3,
  Download,
  Flame,
  LayoutDashboard,
  Target,
} from 'lucide-react'
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import { Account } from './account'
import { DownloadApp, sourceUrl } from './download-app'
import { client, Provider, useStore } from './store'
import { Workspace } from './shell'
import { Button, Logo } from './ui'
import './style.css'
import './mobile.css'

function Landing() {
  const { enterDemo, session, demo: localWorkspace } = useStore()
  const navigate = useNavigate()
  function demo() {
    enterDemo()
    navigate('/app')
  }
  return (
    <div className="landing">
      <header className="landing-nav">
        <Logo />
        <nav className="public-actions" aria-label="Account and app">
          {session && !localWorkspace ? (
            <Link to="/app" className="button button-secondary">
              My workspace
            </Link>
          ) : (
            <>
              <Link to="/login" className="button button-secondary">
                Log in
              </Link>
              <Link to="/signup" className="button button-primary">
                Sign up
              </Link>
            </>
          )}
          <Link
            to="/download"
            className="button button-ghost"
            aria-label="Download app"
          >
            <Download size={17} aria-hidden="true" /> <span>Android</span>
          </Link>
        </nav>
      </header>
      <main className="landing-main">
        <section className="landing-hero">
          <div className="landing-copy">
            <h1>
              Make progress part of your <em>day.</em>
            </h1>
            <p>
              Bring your tasks, goals, and habits together. See what you’ve
              done, know what’s next, and make time to focus.
            </p>
            <div className="landing-actions">
              {client && (
                <Link
                  to={session && !localWorkspace ? '/app' : '/signup'}
                  className="button button-primary"
                >
                  {session && !localWorkspace
                    ? 'Open workspace'
                    : 'Create account'}
                </Link>
              )}
              <Button
                variant={client ? 'secondary' : 'primary'}
                icon={LayoutDashboard}
                onClick={demo}
              >
                Use in browser
              </Button>
              <Link to="/download" className="button button-secondary">
                <Download size={17} aria-hidden="true" /> Download app now
              </Link>
            </div>
          </div>
          <div className="landing-preview nature-scene" aria-hidden="true" />
        </section>
        <section className="landing-tools" aria-label="Workspace features">
          {[
            {
              Icon: Activity,
              title: 'Tasks and progress',
              text: 'Plan deadlines and move work through a list, board, or calendar.',
            },
            {
              Icon: Target,
              title: 'Goals and milestones',
              text: 'Set a measurable target and record progress along the way.',
            },
            {
              Icon: Flame,
              title: 'Habit streaks',
              text: 'Check in daily and see patterns in your consistency.',
            },
            {
              Icon: Clock3,
              title: 'Focus sessions',
              text: 'Start a Pomodoro and see where you spend your time.',
            },
          ].map(({ Icon, title, text }) => (
            <article key={title}>
              <span className="tile-icon purple">
                <Icon size={21} />
              </span>
              <h2>{title}</h2>
              <p>{text}</p>
            </article>
          ))}
        </section>
      </main>
      <footer className="landing-footer">
        <Logo />
        {sourceUrl && (
          <a className="text-link" href={sourceUrl}>
            Source on GitHub
          </a>
        )}
      </footer>
    </div>
  )
}
function DemoEntry() {
  const { enterDemo } = useStore()
  const navigate = useNavigate()
  useEffect(() => {
    enterDemo()
    navigate('/app', { replace: true })
  }, [navigate])
  return null
}
function App() {
  const { recovery } = useStore()
  const { search } = useLocation()
  const [theme, setTheme] = useState(
    () => localStorage.getItem('progressflow.theme') ?? 'light',
  )
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#152019' : '#f4f5ef')
    localStorage.setItem('progressflow.theme', theme)
  }, [theme])
  if (recovery || new URLSearchParams(search).get('recover') === '1')
    return <Account key="recover" mode="recover" />
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/demo" element={<DemoEntry />} />
      <Route path="/login" element={<Account key="login" mode="login" />} />
      <Route
        path="/signup"
        element={<Account key="signup" mode="register" />}
      />
      <Route path="/register" element={<Navigate to="/signup" replace />} />
      <Route path="/forgot" element={<Account key="forgot" mode="forgot" />} />
      <Route path="/download" element={<DownloadApp />} />
      <Route
        path="/app/*"
        element={<Workspace theme={theme} setTheme={setTheme} />}
      />
      <Route path="*" element={<Landing />} />
    </Routes>
  )
}

// Keep old shared tracker links while leaving Supabase's email token fragments intact.
const legacyPath = window.location.hash.slice(1)
if (window.location.pathname === '/' && /^\/(?![/\\])/.test(legacyPath)) {
  const destination = new URL(legacyPath, window.location.origin)
  if (destination.origin === window.location.origin) {
    const params = new URLSearchParams(window.location.search)
    for (const [name, value] of destination.searchParams) params.set(name, value)
    destination.search = params.toString()
    window.history.replaceState(window.history.state, '', destination)
  }
}

createRoot(document.getElementById('root')!).render(
  <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Provider>
      <App />
    </Provider>
  </BrowserRouter>,
)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
