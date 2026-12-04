let workspacePort: MessagePort | undefined
type NotificationStatus = {
  enabled: boolean
  allowed: boolean
  supportsTest: boolean
  syncedDay: string
  nextReminderAt: number
  testResult?: { sent: boolean; receivedAt: number }
}
let notificationStatus: NotificationStatus | undefined
const statusListeners = new Set<() => void>()

export const readAndroidNotificationStatus = () => notificationStatus
export function subscribeAndroidNotificationStatus(listener: () => void) {
  statusListeners.add(listener)
  return () => { statusListeners.delete(listener) }
}
export function sendToAndroid(message: object) {
  if (!workspacePort) return false
  try {
    workspacePort.postMessage(JSON.stringify(message))
    return true
  } catch {
    return false
  }
}

window.addEventListener('message', (event) => {
  if (
    event.data !== 'progressflow:android' ||
    (event.source !== null && event.source !== window) ||
    event.ports.length !== 1
  ) return
  workspacePort?.close()
  workspacePort = event.ports[0]
  workspacePort.onmessage = ({ data }) => {
    try {
      const value = JSON.parse(data)
      if (value?.type === 'notification-test' && typeof value.sent === 'boolean' && notificationStatus) {
        notificationStatus = {
          ...notificationStatus,
          testResult: { sent: value.sent, receivedAt: Date.now() },
        }
        for (const listener of statusListeners) listener()
        return
      }
      if (
        value?.type !== 'notification-status' ||
        typeof value.enabled !== 'boolean' || typeof value.allowed !== 'boolean'
      ) return
      const next = {
        enabled: value.enabled,
        allowed: value.allowed,
        supportsTest: value.supportsTest === true,
        syncedDay: typeof value.syncedDay === 'string' ? value.syncedDay : '',
        nextReminderAt: Number.isSafeInteger(value.nextReminderAt) ? value.nextReminderAt : 0,
        testResult: notificationStatus?.testResult,
      }
      if (notificationStatus && Object.keys(next).every((key) =>
        next[key as keyof NotificationStatus] === notificationStatus?.[key as keyof NotificationStatus],
      )) return
      notificationStatus = next
      for (const listener of statusListeners) listener()
    } catch {}
  }
  sendToAndroid({ action: 'notifications-status' })
})

export function saveInAndroidWorkspace(name: string, text: string) {
  return sendToAndroid({ action: 'save', name, text })
}

export function printWorkspace() {
  if (!sendToAndroid({ action: 'print' })) window.print()
}
