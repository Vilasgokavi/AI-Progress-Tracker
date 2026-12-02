import { useState } from 'react'
import { CalendarDays, Flag, Plus, Target, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  categories,
  colors,
  dateLabel,
  id,
  percent,
  today,
  type Goal,
} from './model'
import { useStore } from './store'
import {
  Button,
  CheckButton,
  Empty,
  Field,
  IconButton,
  Meter,
  Modal,
  Panel,
} from './ui'

const schema = z.object({
  title: z.string().trim().min(1, 'Enter a goal name.').max(120),
  description: z.string().max(4000),
  category: z.string().min(1),
  horizon: z.enum(['Short-term', 'Long-term']),
  target: z.number().finite().positive('Set a target above zero.'),
  current: z.number().finite().nonnegative(),
  unit: z.string().trim().min(1, 'Enter a unit.').max(40),
  due: z.string(),
  color: z.string(),
})
type Form = z.infer<typeof schema>
export function Goals() {
  const { data, incrementGoal } = useStore()
  const [filter, setFilter] = useState('All goals')
  const [logging, setLogging] = useState<string[]>([])
  const [editor, setEditor] = useState<Goal | null>()
  const visible = data.goals.filter(
    (g) =>
      filter === 'All goals' ||
      (filter === 'Completed' ? g.current >= g.target : g.current < g.target),
  )
  return (
    <>
      <div className="toolbar tracker-goal-controls">
        <div className="segmented" role="group" aria-label="Filter goals">
          {['All goals', 'Active', 'Completed'].map((label) => (
            <button
              key={label}
              type="button"
              aria-pressed={filter === label}
              onClick={() => setFilter(label)}
            >
              {label}
            </button>
          ))}
        </div>
        <Button icon={Plus} variant="primary" onClick={() => setEditor(null)}>
          New goal
        </Button>
      </div>
      <div className="card-grid">
        {visible.map((g) => {
          const milestones = data.milestones.filter((m) => m.goal_id === g.id)
          return (
            <Panel key={g.id} className="goal-card">
              <div className="goal-top">
                <span className="tile-icon purple" style={{ color: g.color }}>
                  <Target size={22} />
                </span>
                <span
                  className={
                    'status-pill ' +
                    (g.current >= g.target
                      ? 'done'
                      : g.due && g.due < today()
                        ? 'late'
                        : 'doing')
                  }
                >
                  {g.current >= g.target
                    ? 'Completed'
                    : g.due && g.due < today()
                      ? 'Overdue'
                      : 'Active'}
                </span>
              </div>
              <h2>{g.title}</h2>
              <p>{g.description || g.category + ' · ' + g.horizon}</p>
              <div className="goal-progress">
                <strong>
                  {g.current} / {g.target} {g.unit}
                </strong>
                <strong>{percent(g.current, g.target)}%</strong>
              </div>
              <Meter value={percent(g.current, g.target)} color={g.color} />
              <div className="goal-meta">
                <span>
                  <CalendarDays size={15} />
                  {dateLabel(g.due)}
                </span>
                <span>
                  <Flag size={15} />
                  {milestones.filter((m) => m.done).length}/{milestones.length}{' '}
                  milestones
                </span>
              </div>
              <div className="goal-actions">
                <Button onClick={() => setEditor(g)}>View & edit</Button>
                <Button
                  icon={Plus}
                  disabled={g.current >= g.target || logging.includes(g.id)}
                  onClick={async () => {
                    setLogging((ids) => [...ids, g.id])
                    try {
                      await incrementGoal(g)
                    } finally {
                      setLogging((ids) => ids.filter((id) => id !== g.id))
                    }
                  }}
                >
                  Log 1
                </Button>
              </div>
            </Panel>
          )
        })}
      </div>
      {!visible.length && (
        <Panel>
          <Empty
            title="No goals in this view"
            detail="Create a goal and give yourself something to work toward."
            action={
              <Button icon={Plus} onClick={() => setEditor(null)}>
                Create goal
              </Button>
            }
          />
        </Panel>
      )}
      {editor !== undefined && (
        <GoalEditor goal={editor} onClose={() => setEditor(undefined)} />
      )}
    </>
  )
}
function GoalEditor({
  goal,
  onClose,
}: {
  goal: Goal | null
  onClose: () => void
}) {
  const { data, save, remove, notify } = useStore()
  const [record, setRecord] = useState(goal)
  const [recordId] = useState(() => goal?.id ?? id())
  const [title, setTitle] = useState(''),
    [due, setDue] = useState(''),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: goal?.title ?? '',
      description: goal?.description ?? '',
      category: goal?.category ?? 'Learning',
      horizon: goal?.horizon ?? 'Short-term',
      target: goal?.target ?? 10,
      current: goal?.current ?? 0,
      unit: goal?.unit ?? '',
      due: goal?.due ?? '',
      color: goal?.color ?? colors[0],
    },
  })
  async function submit(form: Form, stay = false) {
    const next: Goal = {
      ...form,
      id: recordId,
      due: form.due || null,
    }
    if (await save('goals', next, record ?? undefined)) {
      notify(record ? 'Goal updated' : 'Goal created')
      if (stay) setRecord(next)
      else onClose()
    }
  }
  return (
    <Modal
      title={record ? 'Goal details' : 'New goal'}
      description="Set a measurable target and track its milestones."
      onClose={onClose}
    >
      <form
        className="form-stack"
        id="goal-form"
        onSubmit={handleSubmit((form) => submit(form))}
      >
        <Field label="Goal name" error={errors.title?.message}>
          <input maxLength={120} autoFocus {...register('title')} />
        </Field>
        <Field label="Description">
          <textarea rows={2} maxLength={4000} {...register('description')} />
        </Field>
        <div className="form-grid">
          <Field label="Target" error={errors.target?.message}>
            <input
              type="number"
              min="0.01"
              step="any"
              {...register('target', { valueAsNumber: true })}
            />
          </Field>
          <Field label="Current progress" error={errors.current?.message}>
            <input
              type="number"
              min="0"
              step="any"
              {...register('current', { valueAsNumber: true })}
            />
          </Field>
          <Field label="Unit" error={errors.unit?.message}>
            <input
              placeholder="Hours, books, lessons…"
              maxLength={40}
              {...register('unit')}
            />
          </Field>
          <Field label="Target date">
            <input type="date" {...register('due')} />
          </Field>
          <Field label="Time frame">
            <select {...register('horizon')}>
              <option>Short-term</option>
              <option>Long-term</option>
            </select>
          </Field>
          <Field label="Category">
            <select {...register('category')}>
              {[
                ...new Set([
                  ...categories,
                  ...data.categories.map((c) => c.title),
                  ...(goal ? [goal.category] : []),
                ]),
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Progress color">
          <select {...register('color')}>
            {colors.map((c, i) => (
              <option key={c} value={c}>
                {['Indigo', 'Cyan', 'Green', 'Amber', 'Pink'][i]}
              </option>
            ))}
          </select>
        </Field>
      </form>
      {record && (
        <div className="children-list">
          <h3>Milestones</h3>
          {data.milestones
            .filter((m) => m.goal_id === record.id)
            .map((m) => (
              <div className="child-row" key={m.id}>
                <CheckButton
                  checked={m.done}
                  label={m.title}
                  onClick={() =>
                    void save('milestones', { ...m, done: !m.done }, m)
                  }
                />
                <span>{m.title}</span>
                <small>{dateLabel(m.due)}</small>
                <IconButton
                  icon={Trash2}
                  label={'Remove ' + m.title}
                  onClick={() => void remove('milestones', m.id)}
                />
              </div>
            ))}
          <form
            className="milestone-form"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!title.trim() || busy) return
              setBusy(true)
              if (
                await save('milestones', {
                  id: id(),
                  goal_id: record.id,
                  title: title.trim(),
                  due: due || null,
                  done: false,
                })
              ) {
                setTitle('')
                setDue('')
              }
              setBusy(false)
            }}
          >
            <input
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New milestone"
              aria-label="Milestone title"
            />
            <input
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              aria-label="Milestone due date"
            />
            <Button type="submit" icon={Plus} disabled={busy || !title.trim()}>
              Add
            </Button>
          </form>
        </div>
      )}
      <div className="modal-footer">
        {record && (
          <Button
            variant="danger"
            icon={Trash2}
            disabled={busy || isSubmitting}
            onClick={async () => {
              if (!confirm) {
                setConfirm(true)
                return
              }
              setBusy(true)
              if (await remove('goals', record.id)) {
                notify('Goal deleted')
                onClose()
              } else setBusy(false)
            }}
          >
            {confirm ? 'Confirm delete' : 'Delete'}
          </Button>
        )}
        <span className="spacer" />
        {!record && (
          <Button
            disabled={isSubmitting}
            onClick={handleSubmit((form) => submit(form, true))}
          >
            Save & add milestones
          </Button>
        )}
        <Button
          form="goal-form"
          type="submit"
          variant="primary"
          disabled={busy || isSubmitting}
        >
          {isSubmitting ? 'Saving…' : 'Save goal'}
        </Button>
      </div>
    </Modal>
  )
}
