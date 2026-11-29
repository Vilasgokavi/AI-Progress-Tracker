import { useEffect, useState } from 'react'
import { Download, Smartphone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from './store'
import { Logo, Panel } from './ui'

const bundledApk = '/downloads/progressflow.apk'
const repository = import.meta.env.VITE_GITHUB_REPOSITORY?.trim()
export const sourceUrl = /^[\w.-]+\/[\w.-]+$/.test(repository ?? '')
  ? 'https://github.com/' + repository
  : undefined

function configuredDownload() {
  const value = import.meta.env.VITE_ANDROID_APK_URL?.trim()
  if (!value) return undefined
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\'))
    return value
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : undefined
  } catch {
    return undefined
  }
}

export function DownloadApp() {
  const { session, demo } = useStore()
  const [apk, setApk] = useState(configuredDownload)
  const [checking, setChecking] = useState(() => !configuredDownload())
  useEffect(() => {
    if (configuredDownload()) return
    const controller = new AbortController()
    void fetch(bundledApk, { method: 'HEAD', signal: controller.signal })
      .then((response) => {
        const type = response.headers.get('Content-Type') ?? ''
        if (
          response.ok &&
          (type.includes('application/vnd.android.package-archive') ||
            (type.includes('application/octet-stream') &&
              Number(response.headers.get('Content-Length')) > 0))
        ) {
          setApk(bundledApk)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false)
      })
    return () => controller.abort()
  }, [])

  return (
    <main className="auth-page">
      <div className="auth-top">
        <Logo />
        <Link to="/" className="text-link">
          Home
        </Link>
      </div>
      <Panel className="auth-card download-card">
        <span className="tile-icon purple">
          <Smartphone size={21} aria-hidden="true" />
        </span>
        <h1>Download ProgressFlow</h1>
        <p>Install the Android app or open ProgressFlow in your browser.</p>
        <div className="form-stack">
          {apk ? (
            <>
              <a href={apk} className="button button-primary" download>
                <Download size={17} aria-hidden="true" /> Download Android APK
              </a>
              <p className="muted">
                For Android 6.0 and later. Open the APK from your downloads to
                install it. On first launch, the app may ask for this site’s
                address.
              </p>
              <code className="download-address">{location.origin}</code>
            </>
          ) : (
            <p className="notice-box" role="status">
              {checking
                ? 'Checking Android download…'
                : 'An Android release is not available on this site yet.'}
            </p>
          )}
          <Link
            to={session && !demo ? '/app' : '/demo'}
            className="button button-secondary"
          >
            Use in browser
          </Link>
        </div>
      </Panel>
    </main>
  )
}
