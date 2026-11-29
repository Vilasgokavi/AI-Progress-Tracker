import { useMemo, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import type { Data } from './model'
import { errorText, useStore } from './store'
import { Button, Field, Modal } from './ui'
import {
  planWorkspaceRestore,
  prepareWorkspaceBackup,
} from './workspace-backup'

function RestoreDialog({ onClose }: { onClose: () => void }) {
  const { data, demo, session, restoreWorkspace, notify } = useStore()
  const reading = useRef(0)
  const saving = useRef(false)
  const [backup, setBackup] = useState<Data>()
  const [pending, setPending] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState('')
  const { preview, previewError } = useMemo(() => {
    if (!backup) return {}
    try {
      return { preview: planWorkspaceRestore(data, backup) }
    } catch (problem) {
      return { previewError: errorText(problem) }
    }
  }, [backup, data])

  async function choose(file?: File) {
    const selection = ++reading.current
    setBackup(undefined)
    setError('')
    if (!file) {
      setPending(false)
      return
    }
    setPending(true)
    try {
      if (file.size > 10 * 1024 * 1024)
        throw new Error('Choose a backup smaller than 10 MB.')
      const parsed = await prepareWorkspaceBackup(
        await file.text(),
        demo ? undefined : session?.user.id,
      )
      if (selection !== reading.current) return
      setBackup(parsed)
    } catch (problem) {
      if (selection === reading.current) setError(errorText(problem))
    } finally {
      if (selection === reading.current) setPending(false)
    }
  }

  return (
    <Modal
      title="Restore workspace"
      description="Matching records use the version already in your workspace."
      onClose={() => {
        if (!saving.current) onClose()
      }}
    >
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!backup || !preview?.count || saving.current) return
          saving.current = true
          setRestoring(true)
          const restored = await restoreWorkspace(backup)
          saving.current = false
          if (restored === null) setRestoring(false)
          else {
            notify(
              restored
                ? 'Restored ' +
                    restored +
                    (restored === 1 ? ' record' : ' records')
                : 'This backup has no new records.',
            )
            onClose()
          }
        }}
      >
        <Field label="ProgressFlow backup file">
          <input
            type="file"
            accept=".json,application/json"
            disabled={restoring}
            onChange={(event) => void choose(event.target.files?.[0])}
          />
        </Field>
        {pending && <p role="status">Checking backup…</p>}
        {(error || previewError) && (
          <p className="form-error" role="alert">
            {error || previewError}
          </p>
        )}
        {preview && (
          <div className="backup-preview" role="status">
            <strong>
              {preview.count} {preview.count === 1 ? 'record' : 'records'} to
              add
            </strong>
            {preview.skipped > 0 && (
              <p>
                {preview.skipped} matching or conflicting{' '}
                {preview.skipped === 1 ? 'record' : 'records'} to skip
              </p>
            )}
          </div>
        )}
        <div className="modal-footer">
          <Button onClick={onClose} disabled={restoring}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={pending || restoring || !preview?.count}
          >
            {restoring ? 'Restoring…' : 'Restore backup'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function RestoreWorkspaceButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button icon={Upload} onClick={() => setOpen(true)}>
        Restore from JSON
      </Button>
      {open && <RestoreDialog onClose={() => setOpen(false)} />}
    </>
  )
}
