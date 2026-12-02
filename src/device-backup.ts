import { tables, today, type Data } from './model'

const prefix = (owner: string) => 'progressflow.recovery.v1.' + owner + '.'
type RecoveryCopy = { savedAt: string; data: Data }
type CopyKind = 'daily' | 'before-delete'

export function readRecoveryCopy(owner: string, kind: CopyKind): RecoveryCopy | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(prefix(owner) + kind) ?? 'null')
    if (value?.savedAt && value.data) return value
  } catch {}
}

export function keepRecoveryCopy(owner: string, data: Data, kind: CopyKind) {
  if (!tables.some((table) => data[table].length)) return
  if (kind === 'daily' && readRecoveryCopy(owner, kind)?.savedAt === today()) return
  try {
    localStorage.setItem(prefix(owner) + kind, JSON.stringify({ savedAt: today(), data }))
  } catch {}
}

export function clearRecoveryCopies(owner: string) {
  try {
    localStorage.removeItem(prefix(owner) + 'daily')
    localStorage.removeItem(prefix(owner) + 'before-delete')
  } catch {}
}
