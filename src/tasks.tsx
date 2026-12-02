import { useState } from 'react'
import {
  CalendarDays,
  Columns3,
  LayoutList,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  categories,
  dateLabel,
  id,
  priorities,
  statuses,
  today,
  type Status,
  type Task,
} from './model'
import { useStore } from './store'
import {
  Button,
  CheckButton,
  Empty,
  Field,
  IconButton,
  Modal,
  PageTitle,
  Panel,
  Select,
} from './ui'
import { Schedule } from './schedule'

const schema = z.object({
  title: z.string().trim().min(1, 'Enter a task title.').max(120),
  category: z.string().min(1),
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
  status: z.enum(['todo', 'doing', 'done']),
  description: z.string().max(4000),
  notes: z.string().max(4000),
  due: z.string(),
})
type Form = z.infer<typeof schema>
export function TaskEditor({
  task,
  onClose,
}: {
  task: Task | null
  onClose: () => void
}) {
  const { data, save, remove, notify } = useStore()
  const [details, setDetails] = useState(task)
  const [recordId] = useState(() => task?.id ?? id())
  const [item, setItem] = useState('')
  const [childBusy, setChildBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: task?.title ?? '',
      category: task?.category ?? 'Work',
      priority: task?.priority ?? 'Medium',
      status: task?.status ?? 'todo',
      description: task?.description ?? '',
      notes: task?.notes ?? '',
      due: task?.due ?? '',
    },
  })
  const subtasks = data.subtasks
    .filter((t) => t.task_id === details?.id)
    .sort((a, b) => a.position - b.position)
  const options = [
    ...new Set([
      ...categories,
      ...data.categories.map((c) => c.title),
      ...(task ? [task.category] : []),
    ]),
  ]
  async function submit(form: Form, keepOpen = false) {
    const record: Task = {
      ...form,
      id: recordId,
      due: form.due || null,
      created_at: details?.created_at ?? new Date().toISOString(),
      completed_at:
        form.status === 'done'
          ? (details?.completed_at ?? new Date().toISOString())
          : null,
    }
    if (await save('tasks', record, details ?? undefined)) {
      notify(details ? 'Task updated' : 'Task created')
      if (keepOpen) setDetails(record)
      else onClose()
    }
  }
  async function add() {
    if (!details || !item.trim()) return
    setChildBusy(true)
    if (
      await save('subtasks', {
        id: id(),
        task_id: details.id,
        title: item.trim(),
        done: false,
        position: (subtasks.at(-1)?.position ?? -1) + 1,
      })
    )
      setItem('')
    setChildBusy(false)
  }
  return (
    <Modal
      title={details ? 'Task details' : 'New task'}
      description={
        details
          ? 'Update the task or work through its checklist.'
          : 'Add something to your workspace.'
      }
      onClose={onClose}
    >
      <form
        id="task-form"
        className="form-stack"
        onSubmit={handleSubmit((v) => submit(v))}
      >
        <Field label="Task title" error={errors.title?.message}>
          <input
            autoFocus
            placeholder="What needs to get done?"
            maxLength={120}
            {...register('title')}
          />
        </Field>
        <div className="form-grid">
          <Field label="Category">
            <select {...register('category')}>
              {options.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Priority">
            <select {...register('priority')}>
              {priorities.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select {...register('status')}>
              {Object.entries(statuses).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Due date">
            <input type="date" {...register('due')} />
          </Field>
        </div>
        <Field label="Description">
          <textarea rows={2} maxLength={4000} {...register('description')} />
        </Field>
        <Field label="Notes">
          <textarea rows={2} maxLength={4000} {...register('notes')} />
        </Field>
      </form>
      {details && (
        <div className="children-list">
          <h3>
            Checklist{' '}
            <small>
              {subtasks.filter((s) => s.done).length}/{subtasks.length}
            </small>
          </h3>
          {subtasks.map((s) => (
            <div className="child-row" key={s.id}>
              <CheckButton
                checked={s.done}
                label={s.title}
                onClick={() => void save('subtasks', { ...s, done: !s.done }, s)}
              />
              <span>{s.title}</span>
              <IconButton
                icon={Trash2}
                label={'Remove ' + s.title}
                onClick={() => void remove('subtasks', s.id)}
              />
            </div>
          ))}
          <form
            className="input-row"
            onSubmit={(e) => {
              e.preventDefault()
              void add()
            }}
          >
            <input
              value={item}
              onChange={(e) => setItem(e.target.value)}
              placeholder="Add a checklist item"
              aria-label="Checklist item"
              maxLength={120}
            />
            <Button
              type="submit"
              icon={Plus}
              disabled={childBusy || !item.trim()}
            >
              Add
            </Button>
          </form>
        </div>
      )}
      <div className="modal-footer">
        {details && (
          <Button
            variant="danger"
            icon={Trash2}
            disabled={deleting || isSubmitting}
            onClick={async () => {
              if (!confirm) {
                setConfirm(true)
                return
              }
              setDeleting(true)
              if (await remove('tasks', details.id)) {
                notify('Task deleted')
                onClose()
              } else setDeleting(false)
            }}
          >
            {confirm ? 'Confirm delete' : 'Delete'}
          </Button>
        )}
        <span className="spacer" />
        {details ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <Button
            onClick={handleSubmit((v) => submit(v, true))}
            disabled={isSubmitting}
          >
            Save & add checklist
          </Button>
        )}
        <Button
          form="task-form"
          type="submit"
          variant="primary"
          disabled={isSubmitting || deleting}
        >
          {isSubmitting ? 'Saving…' : details ? 'Save changes' : 'Create task'}
        </Button>
      </div>
    </Modal>
  )
}
const views = [
  { name: 'List', icon: LayoutList },
  { name: 'Kanban', icon: Columns3 },
  { name: 'Calendar', icon: CalendarDays },
] as const
export function Tasks({
  onNew,
  onTask,
}: {
  onNew: () => void
  onTask: (task: Task) => void
}) {
  const { data, changeStatus } = useStore()
  const [view, setView] = useState<(typeof views)[number]['name']>('List')
  const [search, setSearch] = useState(''),
    [category, setCategory] = useState(''),
    [status, setStatus] = useState(''),
    [priority, setPriority] = useState(''),
    [sort, setSort] = useState('Due date')
  const [target, setTarget] = useState<Status | null>(null)
  const order =
    sort === 'Newest'
      ? (a: Task, b: Task) => b.created_at.localeCompare(a.created_at)
      : sort === 'Priority'
        ? (a: Task, b: Task) =>
            priorities.indexOf(b.priority) - priorities.indexOf(a.priority)
        : (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999')
  const list = data.tasks
    .filter(
      (t) =>
        (t.title + ' ' + t.description + ' ' + t.notes)
          .toLowerCase()
          .includes(search.trim().toLowerCase()) &&
        (!category || t.category === category) &&
        (!status || t.status === status) &&
        (!priority || t.priority === priority),
    )
    .sort(order)
  return (
    <>
      <PageTitle
        title="My tasks"
        description="Organize your work and keep deadlines in sight."
        action={
          <Button icon={Plus} variant="primary" onClick={onNew}>
            New task
          </Button>
        }
      />
      <Panel className="filter-panel">
        <div className="toolbar">
          <div className="segmented" aria-label="Task view">
            {views.map(({ name, icon: Icon }) => (
              <button
                key={name}
                type="button"
                aria-pressed={view === name}
                onClick={() => setView(name)}
              >
                <Icon size={16} />
                {name}
              </button>
            ))}
          </div>
          <div className="search-field">
            <Search size={17} />
            <input
              aria-label="Search tasks"
              placeholder="Search tasks…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="toolbar filters">
          <Select
            label="Filter by status"
            value={status}
            onChange={setStatus}
            choices={[
              { value: '', label: 'All statuses' },
              ...Object.entries(statuses).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          <Select
            label="Filter by category"
            value={category}
            onChange={setCategory}
            choices={[
              { value: '', label: 'All categories' },
              ...new Set([
                ...categories,
                ...data.categories.map((c) => c.title),
                ...data.tasks.map((t) => t.category),
              ]),
            ]}
          />
          <Select
            label="Filter by priority"
            value={priority}
            onChange={setPriority}
            choices={[{ value: '', label: 'All priorities' }, ...priorities]}
          />
          <Select
            label="Sort tasks"
            value={sort}
            onChange={setSort}
            choices={['Due date', 'Newest', 'Priority']}
          />
          <span className="spacer" />
          <span className="muted">
            {list.length} {list.length === 1 ? 'task' : 'tasks'}
          </span>
        </div>
      </Panel>
      {view === 'Calendar' ? (
        <Schedule tasks={list} tasksOnly onTask={onTask} />
      ) : view === 'Kanban' ? (
        <div className="board">
          {(Object.keys(statuses) as Status[]).map((key) => (
            <section
              key={key}
              className={'board-lane ' + (target === key ? 'drop-target' : '')}
              onDragOver={(e) => {
                e.preventDefault()
                setTarget(key)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node))
                  setTarget(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                setTarget(null)
                const task = list.find(
                  (t) => t.id === e.dataTransfer.getData('text/plain'),
                )
                if (task) void changeStatus(task, key)
              }}
            >
              <h2>
                <span className={'status-light ' + key} />
                {statuses[key]}{' '}
                <small>
                  {list.filter((task) => task.status === key).length}
                </small>
              </h2>
              {list
                .filter((task) => task.status === key)
                .map((task) => (
                  <article
                    className="board-card"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', task.id)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragEnd={() => setTarget(null)}
                    key={task.id}
                  >
                    <button className="row-title" onClick={() => onTask(task)}>
                      <strong>{task.title}</strong>
                      <span>{task.category}</span>
                    </button>
                    <div className="board-meta">
                      <span className={'pill ' + task.priority.toLowerCase()}>
                        {task.priority}
                      </span>
                      <span className="row-date">{dateLabel(task.due)}</span>
                    </div>
                    <Select
                      label={'Move ' + task.title}
                      value={task.status}
                      onChange={(v) => void changeStatus(task, v as Status)}
                      choices={Object.entries(statuses).map(
                        ([value, label]) => ({ value, label }),
                      )}
                    />
                  </article>
                ))}
              {!list.some((task) => task.status === key) && (
                <p className="lane-empty">No tasks here</p>
              )}
            </section>
          ))}
        </div>
      ) : (
        <Panel className="task-list">
          {list.length ? (
            <>
              <div className="table-head">
                <span>Task</span>
                <span>Priority</span>
                <span>Due date</span>
                <span>Status</span>
              </div>
              {list.map((task) => (
                <div className="task-line" key={task.id}>
                  <div className="task-name">
                    <CheckButton
                      checked={task.status === 'done'}
                      label={
                        (task.status === 'done' ? 'Reopen ' : 'Complete ') +
                        task.title
                      }
                      onClick={() =>
                        void changeStatus(
                          task,
                          task.status === 'done' ? 'todo' : 'done',
                        )
                      }
                    />
                    <button className="row-title" onClick={() => onTask(task)}>
                      <strong>{task.title}</strong>
                      <span>{task.category}</span>
                    </button>
                  </div>
                  <span className={'pill ' + task.priority.toLowerCase()}>
                    {task.priority}
                  </span>
                  <span
                    className={
                      'row-date ' +
                      (task.due && task.due < today() && task.status !== 'done'
                        ? 'overdue'
                        : '')
                    }
                  >
                    {dateLabel(task.due)}
                  </span>
                  <span className={'status-pill ' + task.status}>
                    {statuses[task.status]}
                  </span>
                </div>
              ))}
            </>
          ) : (
            <Empty
              title="No matching tasks"
              detail="Change your filters or add a task."
              action={
                <Button icon={Plus} onClick={onNew}>
                  New task
                </Button>
              }
            />
          )}
        </Panel>
      )}
    </>
  )
}
