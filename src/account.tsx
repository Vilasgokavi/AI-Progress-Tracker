import { useEffect, useState, type FormEvent, type SyntheticEvent } from 'react'
import { Bell, Download, LogOut, Plus, Settings2, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { exportWorkspace } from './analytics'
import { AndroidNotificationsPreference } from './android-notifications'
import { RestoreWorkspaceButton } from './backup-restore'
import { readRecoveryCopy } from './device-backup'
import { categories, dateLabel, id } from './model'
import {
  client,
  errorText,
  previousBrowserWorkspace,
  requireSignupEmailConfirmation,
  resetEmailKey,
  signupEmailKey,
  useStore,
} from './store'
import {
  Button,
  Field,
  IconButton,
  Logo,
  PageTitle,
  Panel,
  initials,
} from './ui'

type Mode = 'login' | 'register' | 'forgot' | 'recover'
type CodePurpose = 'signup' | 'recovery'

function sendResetCode(auth: NonNullable<typeof client>['auth'], email: string) {
  return auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + '/?recover=1',
  })
}

export function Account({ mode }: { mode: Mode }) {
  const { session, ready, recovery, endRecovery, logout, notify } = useStore()
  const navigate = useNavigate()
  const { state } = useLocation()
  const workspace =
    typeof state?.returnTo === 'string' && /^\/app(?:[/?]|$)/.test(state.returnTo)
      ? state.returnTo
      : '/app'
  const [problem, setProblem] = useState('')
  const [passwordSaved, setPasswordSaved] = useState(false)
  const [revealed, setRevealed] = useState(false)
  // Browsers can autofill saved credentials on a newly mounted form.
  const [emailFocused, setEmailFocused] = useState(false)
  const [passwordFocused, setPasswordFocused] = useState(false)
  const emailKey = mode === 'register' ? signupEmailKey : mode === 'forgot' ? resetEmailKey : null
  const [pendingEmail, setPendingEmail] = useState(() =>
    emailKey ? sessionStorage.getItem(emailKey) ?? '' : '',
  )
  const accountMode = mode === 'login' || mode === 'register'
  const confirmPassword = mode === 'register' || mode === 'recover'
  const needsEmail = mode !== 'recover',
    needsPassword = mode !== 'forgot'
  const schema = z
    .object({
      email: needsEmail
        ? z.string().trim().email('Enter a valid email address.')
        : z.string(),
      password: needsPassword
        ? z
            .string()
            .min(
              mode === 'login' ? 1 : 8,
              mode === 'login'
                ? 'Enter your password.'
                : 'Use at least eight characters.',
            )
            .max(128)
        : z.string(),
      name:
        mode === 'register'
          ? z.string().trim().min(1, 'Enter your name.').max(80)
          : z.string(),
      confirmation: z.string(),
    })
    .refine((form) => !confirmPassword || form.confirmation === form.password, {
      path: ['confirmation'],
      message: 'Passwords must match.',
    })
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', name: '', confirmation: '' },
  })
  const title = {
    login: 'Log in to ProgressFlow',
    register: pendingEmail ? 'Verify your email' : 'Create your account',
    forgot: pendingEmail ? 'Enter your reset code' : 'Reset your password',
    recover: 'Choose a new password',
  }[mode]
  useEffect(() => {
    const previous = document.title
    document.title = title
    return () => { document.title = previous }
  }, [title])
  if (ready && session && mode !== 'recover' && !recovery && !isSubmitting)
    return <Navigate to={workspace} replace />
  const explain = {
    login: 'Open your synced ProgressFlow workspace.',
    register: 'We’ll email you a code to confirm your new account.',
    forgot: 'Enter your email to request a password reset code.',
    recover: 'Use at least eight characters for your new password.',
  }[mode]

  function finishSignup() {
    sessionStorage.removeItem(signupEmailKey)
    endRecovery()
    navigate(workspace, { replace: true })
  }

  function showCode(email: string) {
    if (!emailKey) return
    sessionStorage.setItem(emailKey, email)
    setPendingEmail(email)
  }

  function unlockCredential(event: SyntheticEvent<HTMLInputElement>) {
    const input = event.currentTarget
    if (!input.readOnly) return
    // Enable the field before the browser opens its keyboard on tap.
    input.readOnly = false
    if (input.name === 'email') setEmailFocused(true)
    else setPasswordFocused(true)
  }

  async function submit(form: z.infer<typeof schema>) {
    if (!client) return
    setProblem('')
    try {
      const origin = window.location.origin
      if (mode === 'login') {
        const { error } = await client.auth.signInWithPassword({
          email: form.email,
          password: form.password,
        })
        if (error?.code === 'email_not_confirmed') {
          sessionStorage.setItem(signupEmailKey, form.email)
          navigate('/signup', { state, replace: true })
          return
        }
        if (error) throw error
        sessionStorage.removeItem(signupEmailKey)
        sessionStorage.removeItem(resetEmailKey)
        endRecovery()
        navigate(workspace, { replace: true })
      } else if (mode === 'register') {
        await requireSignupEmailConfirmation()
        const { data, error } = await client.auth.signUp({
          email: form.email,
          password: form.password,
          options: { emailRedirectTo: origin + '/login', data: { name: form.name } },
        })
        if (error) throw error
        if (data.session) {
          await client.auth.signOut({ scope: 'local' })
          throw new Error('Signup needs email verification enabled. Contact the site owner.')
        }
        showCode(form.email)
      } else if (mode === 'forgot') {
        const { error } = await sendResetCode(client.auth, form.email)
        if (error) throw error
        showCode(form.email)
      } else {
        if (!session || !recovery)
          throw new Error('Verify your reset code before changing your password.')
        if (!passwordSaved) {
          const { error } = await client.auth.updateUser({ password: form.password })
          if (error) throw error
          setPasswordSaved(true)
        }
        if (!(await logout('local')))
          throw new Error('Your password was saved. Select Log in again to finish.')
        notify('Password updated. Log in with your new password.')
        navigate('/login', { replace: true })
      }
    } catch (error) {
      setProblem(errorText(error))
    }
  }
  return (
    <main className="auth-page">
      <div className="auth-top">
        <Logo />
        <Link to="/" className="text-link">
          Home
        </Link>
      </div>
      <Panel className="auth-card">
        <h1>{title}</h1>
        {pendingEmail ? (
          <p>
            {mode === 'forgot'
              ? 'If there’s an account for this email, look for a six-digit code sent to '
              : 'Enter the six-digit code from the email sent to '}
            <strong>{pendingEmail}</strong>.
          </p>
        ) : (
          <p>{explain}</p>
        )}
        {accountMode && !pendingEmail && (
          <nav className="auth-choice" aria-label="Account">
            <Link
              to="/login"
              state={state}
              aria-current={mode === 'login' ? 'page' : undefined}
            >
              Log in
            </Link>
            <Link
              to="/signup"
              state={state}
              aria-current={mode === 'register' ? 'page' : undefined}
            >
              Sign up
            </Link>
          </nav>
        )}
        {!client ? (
          <div className="notice-box">
            <strong>Accounts are unavailable on this site.</strong>
          </div>
        ) : pendingEmail ? (
          <EmailCode
            email={pendingEmail}
            purpose={mode === 'forgot' ? 'recovery' : 'signup'}
            onVerified={mode === 'forgot' ? undefined : finishSignup}
            onBack={() => {
              if (emailKey) sessionStorage.removeItem(emailKey)
              setPendingEmail('')
              setRevealed(false)
            }}
          />
        ) : mode === 'recover' && (!ready || !session || !recovery) ? (
          <div className="notice-box">
            {ready ? (
              <>
                <strong>This reset request has expired or is invalid.</strong>
                <p><Link className="text-link" to="/forgot">Request a new reset code</Link></p>
              </>
            ) : (
              <p role="status">Checking your password reset request…</p>
            )}
          </div>
        ) : (
          <form
            className="form-stack"
            onSubmit={handleSubmit(submit)}
            autoComplete={mode === 'login' ? 'off' : undefined}
            noValidate
          >
            {mode === 'register' && (
              <Field label="Full name" error={errors.name?.message}>
                <input autoComplete="name" {...register('name')} />
              </Field>
            )}
            {needsEmail && (
              <Field label="Email address" error={errors.email?.message}>
                <input
                  type="email"
                  autoComplete={mode === 'login' ? 'off' : 'email'}
                  readOnly={mode === 'login' && !emailFocused}
                  onFocus={unlockCredential}
                  onPointerDown={unlockCredential}
                  {...register('email')}
                />
              </Field>
            )}
            {needsPassword && !passwordSaved && (
              <Field
                label={mode === 'recover' ? 'New password' : 'Password'}
                error={errors.password?.message}
              >
                <input
                  type={revealed ? 'text' : 'password'}
                  autoComplete={
                    mode === 'login' ? 'off' : 'new-password'
                  }
                  readOnly={mode === 'login' && !passwordFocused}
                  onFocus={unlockCredential}
                  onPointerDown={unlockCredential}
                  {...register('password')}
                />
              </Field>
            )}
            {confirmPassword && !passwordSaved && (
              <Field
                label="Confirm password"
                error={errors.confirmation?.message}
              >
                <input
                  type={revealed ? 'text' : 'password'}
                  autoComplete="new-password"
                  {...register('confirmation')}
                />
              </Field>
            )}
            {needsPassword && !passwordSaved && (
              <button
                className="text-link auth-reveal"
                type="button"
                onClick={() => setRevealed(!revealed)}
              >
                {revealed ? 'Hide password' : 'Show password'}
              </button>
            )}
            {mode === 'login' && (
              <Link className="text-link" to="/forgot" state={state}>
                Forgot your password?
              </Link>
            )}
            {problem && (
              <p role="alert" className="error">
                {problem}
              </p>
            )}
            {passwordSaved && (
              <p role="status" className="notice-box">
                Password saved.
              </p>
            )}
            <Button
              variant="primary"
              type="submit"
              disabled={isSubmitting || !ready}
            >
              {isSubmitting
                ? 'Please wait…'
                : {
                    login: 'Log in',
                    register: 'Send verification code',
                    forgot: 'Send reset code',
                    recover: passwordSaved ? 'Log in again' : 'Update password',
                  }[mode]}
            </Button>
          </form>
        )}
        {!accountMode && !(mode === 'recover' && recovery) && (
          <div className="auth-actions">
            <Link to="/login" state={state}>Back to login</Link>
          </div>
        )}
      </Panel>
    </main>
  )
}

function EmailCode({ email, purpose, onVerified, onBack }: {
  email: string
  purpose: CodePurpose
  onVerified?: () => void
  onBack: () => void
}) {
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState<'verify' | 'resend'>()

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!client || busy) return
    if (!/^\d{6}$/.test(code)) {
      setProblem('Enter the six-digit verification code.')
      return
    }
    setBusy('verify')
    setProblem('')
    setMessage('')
    try {
      const { data, error } = await client.auth.verifyOtp({
        email,
        token: code,
        type: purpose === 'recovery' ? 'recovery' : 'email',
      })
      if (error?.code === 'otp_expired')
        throw new Error('That code is invalid or expired. Check it or request a new one.')
      if (error) throw error
      if (!data.session) throw new Error('The code could not be verified. Please try again.')
      onVerified?.()
    } catch (error) {
      setProblem(errorText(error))
    } finally {
      setBusy(undefined)
    }
  }

  async function resend() {
    if (!client || busy) return
    setBusy('resend')
    setProblem('')
    setMessage('')
    try {
      const { error } = purpose === 'recovery'
        ? await sendResetCode(client.auth, email)
        : await client.auth.resend({
            email,
            type: 'signup',
            options: { emailRedirectTo: window.location.origin + '/login' },
          })
      if (error) throw error
      setCode('')
      setMessage('A new code was requested. Check your inbox and spam folder.')
    } catch (error) {
      setProblem(errorText(error))
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <form className="form-stack" onSubmit={verify} noValidate>
      <Field label="Verification code">
        <input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          disabled={Boolean(busy)}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
        />
      </Field>
      {problem && <p className="error" role="alert">{problem}</p>}
      {message && <p className="notice-box" role="status">{message}</p>}
      <Button variant="primary" type="submit" disabled={Boolean(busy)}>
        {busy === 'verify' ? 'Verifying…' : purpose === 'recovery' ? 'Verify reset code' : 'Verify email'}
      </Button>
      <div className="auth-code-actions">
        <button type="button" className="text-link" disabled={Boolean(busy)} onClick={resend}>
          {busy === 'resend' ? 'Sending…' : 'Resend code'}
        </button>
        <button type="button" className="text-link" disabled={Boolean(busy)} onClick={onBack}>
          Change email
        </button>
      </div>
    </form>
  )
}

export function Settings({
  name,
  theme,
  setTheme,
}: {
  name: string
  theme: string
  setTheme: (value: string) => void
}) {
  const {
    data, session, save, remove, notify, logout, lastSync, problem,
    checklistChanges, discardCheck, retrySync,
  } = useStore()
  const [previousWorkspace] = useState(previousBrowserWorkspace)
  const profile = data.profiles[0]
  const [display, setDisplay] = useState(name)
  const [category, setCategory] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#workspace-data')
      document.getElementById('workspace-data')?.scrollIntoView?.()
  }, [hash])
  async function updateProfile(change: { name?: string; reminders?: boolean }) {
    if (!session) return
    setBusy(true)
    if (
      await save('profiles', {
        name: profile?.name ?? name,
        reminders: profile?.reminders ?? true,
        ...change,
        id: profile?.id ?? session.user.id,
      }, profile)
    )
      notify('Profile updated')
    setBusy(false)
  }
  const owner = session?.user.id
  const dailyCopy = owner && readRecoveryCopy(owner, 'daily')
  const deletedCopy = owner && readRecoveryCopy(owner, 'before-delete')
  return (
    <>
      <PageTitle
        title="Settings"
        description="Manage your profile, appearance, and workspace preferences."
      />
      <div className="detail-grid settings-grid">
        <Panel title="Profile" subtitle="Your personal workspace details">
          <div className="settings-profile">
            <span className="avatar">{initials(name)}</span>
            <div>
              <strong>{name}</strong>
              <span>{session?.user.email}</span>
            </div>
          </div>
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (display.trim())
              void updateProfile({ name: display.trim() })
            }}
          >
            <Field label="Display name">
              <input
                value={display}
                onChange={(e) => setDisplay(e.target.value)}
                maxLength={80}
                required
              />
            </Field>
            <div>
              <Button
                variant="primary"
                type="submit"
                disabled={busy || !display.trim()}
              >
                Save profile
              </Button>
            </div>
          </form>
        </Panel>
        <Panel
          title="Preferences"
          subtitle="Choose how your workspace looks and behaves"
        >
          <AndroidNotificationsPreference />
          <div className="settings-row">
            <Settings2 size={20} />
            <div>
              <strong>Appearance</strong>
              <span>Switch between light and dark mode.</span>
            </div>
            <div className="segmented">
              {['light', 'dark'].map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={theme === value}
                  onClick={() => setTheme(value)}
                >
                  {value === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
          </div>
          <div className="settings-row">
            <Bell size={20} />
            <div>
              <strong>Deadline reminders</strong>
              <span>Show due tasks and milestones in Notifications.</span>
            </div>
            <input
              type="checkbox"
              aria-label="Deadline reminders"
              checked={profile?.reminders ?? true}
              disabled={busy}
              onChange={(e) =>
                void updateProfile({
                  reminders: e.target.checked,
                })
              }
            />
          </div>
        </Panel>
        <Panel
          title="Custom categories"
          subtitle="Group tasks, goals, and focus sessions"
        >
          <div className="category-list">
            {categories.map((c) => (
              <span className="tag" key={c}>
                {c}
              </span>
            ))}
            {data.categories.map((c) => (
              <span className="tag" key={c.id}>
                {c.title}
                <IconButton
                  icon={Trash2}
                  label={'Remove ' + c.title + ' category'}
                  onClick={() => void remove('categories', c.id)}
                />
              </span>
            ))}
          </div>
          <form
            className="input-row"
            onSubmit={async (e) => {
              e.preventDefault()
              const title = category.trim()
              if (!title || busy) return
              if (
                [...categories, ...data.categories.map((c) => c.title)].some(
                  (c) => c.toLowerCase() === title.toLowerCase(),
                )
              ) {
                notify('That category already exists')
                return
              }
              setBusy(true)
              if (await save('categories', { id: id(), title })) {
                setCategory('')
                notify('Category added')
              }
              setBusy(false)
            }}
          >
            <input
              aria-label="New category name"
              placeholder="New category name"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              maxLength={60}
            />
            <Button
              icon={Plus}
              type="submit"
              disabled={busy || !category.trim()}
            >
              Add
            </Button>
          </form>
        </Panel>
        <Panel title="Workspace data" subtitle="Sync, export, or restore your workspace">
          <div className="form-stack" id="workspace-data">
            <div className="backup-preview">
              <strong>{problem ? 'Cloud sync unavailable' : 'Cloud sync'}</strong>
              <p>{lastSync
                ? 'Last synced on this device ' + new Date(lastSync).toLocaleString()
                : 'Waiting for the first cloud sync on this device.'}</p>
              {checklistChanges.length > 0 && (
                <ul className="sync-changes">
                  {checklistChanges.map((change) => (
                    <li key={change.key}>
                      <strong>{change.task.title}</strong>
                      <p>{dateLabel(change.task.day)} · {change.done ? 'Complete' : 'Uncheck'}</p>
                      <p>{change.error || 'Waiting to sync'}</p>
                      {change.error && (
                        <Button onClick={() => discardCheck(change.key)}>Dismiss unsent change</Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div><Button onClick={retrySync}>Sync now</Button></div>
            </div>
            <div>
              <Button icon={Download} onClick={() => exportWorkspace(data)}>
                Export workspace JSON
              </Button>
            </div>
            <div>
              <RestoreWorkspaceButton />
            </div>
            {(dailyCopy || deletedCopy) && (
              <div className="backup-preview">
                <strong>Recovery copies on this device</strong>
                <p>Export a copy before signing out if you want to keep it.</p>
                {dailyCopy && (
                  <div><Button icon={Download} onClick={() => exportWorkspace(dailyCopy.data)}>
                    Export daily copy ({dateLabel(dailyCopy.savedAt)})
                  </Button></div>
                )}
                {deletedCopy && (
                  <div><Button icon={Download} onClick={() => exportWorkspace(deletedCopy.data)}>
                    Export copy before deletion ({dateLabel(deletedCopy.savedAt)})
                  </Button></div>
                )}
              </div>
            )}
            {previousWorkspace && (
              <div>
                <Button icon={Download} onClick={() => exportWorkspace(previousWorkspace)}>
                  Export previous browser workspace
                </Button>
              </div>
            )}
            <div>
              <Link className="button button-secondary" to="/download">
                Download app now
              </Link>
            </div>
            <div>
              <Button
                icon={LogOut}
                onClick={async () => {
                  if (await logout())
                    navigate('/login', { replace: true })
                }}
              >
                Sign out
              </Button>
            </div>
          </div>
        </Panel>
      </div>
    </>
  )
}
