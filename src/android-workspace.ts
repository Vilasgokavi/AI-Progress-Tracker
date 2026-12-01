let workspacePort: MessagePort | undefined

window.addEventListener('message', (event) => {
  if (
    event.data !== 'progressflow:android' ||
    (event.source !== null && event.source !== window) ||
    event.ports.length !== 1
  ) return
  workspacePort?.close()
  workspacePort = event.ports[0]
})

export function saveInAndroidWorkspace(name: string, text: string) {
  if (!workspacePort) return false
  workspacePort.postMessage(JSON.stringify({ action: 'save', name, text }))
  return true
}

export function printWorkspace() {
  if (workspacePort) workspacePort.postMessage(JSON.stringify({ action: 'print' }))
  else window.print()
}
