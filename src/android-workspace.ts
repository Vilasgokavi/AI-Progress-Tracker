let workspacePort: MessagePort | undefined
type NotificationStatus = { enabled: boolean; allowed: boolean }
let notificationStatus: NotificationStatus | undefined
const statusListeners = new Set<() => void>()

export const readAndroidNotificationStatus = () => notificationStatus
export function subscribeAndroidNotificationStatus(listener: () => void) {
  statusListeners.add(listener)
  return () => { statusListeners.delete(listener) }
}
export function sendToAndroid(message: object) {
  if (!workspacePort) return false
  workspacePort.postMessage(JSON.stringify(message))
  return true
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
      if (
        value?.type !== 'notification-status' ||
        typeof value.enabled !== 'boolean' || typeof value.allowed !== 'boolean' ||
        (notificationStatus?.enabled === value.enabled && notificationStatus?.allowed === value.allowed)
      ) return
      notificationStatus = { enabled: value.enabled, allowed: value.allowed }
      for (const listener of statusListeners) listener()
    } catch {}
  }
})

export function saveInAndroidWorkspace(name: string, text: string) {
  return sendToAndroid({ action: 'save', name, text })
}

export function printWorkspace() {
  if (!sendToAndroid({ action: 'print' })) window.print()
}
