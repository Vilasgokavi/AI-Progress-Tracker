import { useState } from 'react'
import {
  Activity,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleDashed,
  ClipboardList,
  Flame,
  Hourglass,
  Plus,
  Target,
  Zap,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import {
  activityDays,
  dateLabel,
  daysFrom,
  percent,
  streak,
  taskDay,
  trends,
  weekOf,
  type Task,
} from './model'
import { useStore } from './store'
import { dailyProgress, isRestDay } from './daily-progress'
import { DailyEfficiencyCards, useCurrentDay } from './daily-tracker'
import {
  Button,
  CheckButton,
  Empty,
  Meter,
  Panel,
  Ring,
  Select,
  TextLink,
} from './ui'

export function TrendChart({
  span = 7,
  focus = false,
}: {
  span?: number
  focus?: boolean
}) {
  const { data } = useStore()
  const series = trends(data, span)
  return (
    <div
      className="trend-chart"
      role="img"
      aria-label={
        focus
          ? 'Focus minutes trend'
          : 'Daily completed tasks and checked habits'
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={series}
          margin={{ left: -22, right: 12, top: 10, bottom: 0 }}
        >
          <defs>
            <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity=".24" />
              <stop
                offset="100%"
                stopColor="var(--primary)"
                stopOpacity=".005"
              />
            </linearGradient>
          </defs>
          <CartesianGrid
            stroke="var(--line)"
            strokeDasharray="4 4"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 12 }}
            tickMargin={10}
            minTickGap={23}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            tick={{ fill: 'var(--muted)', fontSize: 12 }}
            tickMargin={6}
            domain={[0, (max: number) => Math.max(focus ? 25 : 4, max + 1)]}
          />
          <Tooltip
            contentStyle={{
              borderRadius: 12,
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              color: 'var(--text)',
            }}
            labelFormatter={(_, rows) =>
              rows?.length ? dateLabel(rows[0].payload.day) : ''
            }
          />
          <Area
            type="monotone"
            dataKey={focus ? 'focus' : 'tasks'}
            name={focus ? 'Focus minutes' : 'Tasks completed'}
            stroke="var(--primary)"
            strokeWidth={2.6}
            fill="url(#trend-fill)"
            activeDot={{ r: 5 }}
          />
          {!focus && (
            <Area
              type="monotone"
              dataKey="habits"
              name="Habits checked"
              stroke="var(--cyan)"
              strokeWidth={2}
              strokeDasharray="5 5"
              fill="transparent"
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function Dashboard({
  name,
  onNew,
  onTask,
}: {
  name: string
  onNew: () => void
  onTask: (task: Task) => void
}) {
  const { data, changeStatus } = useStore()
  const [range, setRange] = useState('7')
  const date = useCurrentDay()
  const monday = weekOf(date)
  const completed = data.tasks.filter((task) => task.status === 'done')
  const pending = data.tasks.filter((task) => task.status !== 'done')
  const dueToday = pending.filter((task) => task.due === date).length
  const completedThisWeek = completed.filter((task) => {
    const day = taskDay(task)
    return day >= monday && day <= date
  }).length
  const completion = percent(completed.length, data.tasks.length)
  const planned = pending
    .filter((t) => t.due)
    .sort((a, b) => a.due!.localeCompare(b.due!))
    .slice(0, 4)
  const history = [
    ...data.tasks
      .filter((t) => t.completed_at)
      .map((t) => ({
        id: t.id,
        title: t.title,
        date: t.completed_at!,
        detail: 'Task completed',
      })),
    ...data.focus_sessions
      .filter((s) => s.kind === 'Focus')
      .map((s) => ({
        id: s.id,
        title: s.category + ' focus session',
        date: s.ended_at,
        detail: s.minutes + ' minutes focused',
      })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 4)
  const tracked = activityDays(data)
  const week = daysFrom(monday, 7)
  const efficiency = dailyProgress(data, date, date)
  const remaining = efficiency.daily.total - efficiency.daily.completed
  const goals = data.goals.filter((g) => g.current < g.target).slice(0, 3)
  const cards = [
    {
      label: 'Total tasks',
      value: data.tasks.length,
      detail: 'Across all categories',
      icon: ClipboardList,
      tone: 'purple',
    },
    {
      label: 'Completed',
      value: completed.length,
      detail: completedThisWeek + ' completed this week',
      icon: CheckCircle2,
      tone: 'green',
    },
    {
      label: 'Pending',
      value: pending.length,
      detail: dueToday + ' due today',
      icon: Hourglass,
      tone: 'amber',
    },
    {
      label: 'Completion rate',
      value: data.tasks.length ? completion + '%' : '—',
      detail:
        completed.length + ' of ' + data.tasks.length + ' tasks completed',
      icon: Activity,
      tone: 'cyan',
    },
  ]
  return (
    <div className="dashboard">
      <div className="dashboard-intro">
        <div>
          <p className="eyebrow">
            <CalendarDays size={14} />
            {dateLabel(date, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <h1>
            Good to see you{name && ', ' + name.split(' ')[0]}
            <span className="heading-period">.</span>
          </h1>
        </div>
        <Button variant="primary" icon={Plus} onClick={onNew}>
          New task
        </Button>
      </div>
      <section className="hero nature-scene">
        <div className="hero-content">
          <h2>Daily Tracker</h2>
          <p>
            {isRestDay(data, date)
              ? 'Rest day.'
              : !efficiency.daily.total
                ? 'No checklist tasks scheduled today.'
                : remaining
                  ? remaining +
                    (remaining === 1
                      ? ' task left today.'
                      : ' tasks left today.')
                  : 'Today’s checklist is complete.'}
          </p>
        </div>
        <Link to="/app/daily" className="button hero-tracker-link">
          Open Daily Tracker
        </Link>
      </section>
      <section
        className="dashboard-efficiency"
        aria-label="Daily Tracker efficiency"
      >
        <DailyEfficiencyCards
          stats={efficiency}
          date={date}
          currentDay={date}
        />
      </section>
      <section aria-labelledby="dashboard-tasks-title">
        <h2 className="dashboard-section-title" id="dashboard-tasks-title">
          My Tasks
        </h2>
        <div className="metric-grid">
          {cards.map(({ label, value, detail, icon: Icon, tone }, i) => (
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.055 }}
              className="panel metric"
              key={label}
            >
              <div className="metric-top">
                <span className={'tile-icon ' + tone}>
                  <Icon size={19} />
                </span>
                <span>{label}</span>
              </div>
              <div className="metric-bottom">
                <strong>{value}</strong>
                {i === 3 && data.tasks.length > 0 && (
                  <Ring value={completion} size={33} stroke={3}>
                    {' '}
                    <Activity size={12} />
                  </Ring>
                )}
              </div>
              <p>{detail}</p>
            </motion.section>
          ))}
        </div>
      </section>
      <div className="dashboard-grid">
        <Panel
          title="Weekly overview"
          subtitle="Track your activity over time"
          action={
            <Select
              value={range}
              onChange={setRange}
              label="Overview date range"
              choices={[
                { value: '7', label: 'Last 7 days' },
                { value: '14', label: 'Last 14 days' },
                { value: '30', label: 'Last 30 days' },
              ]}
            />
          }
        >
          <TrendChart span={Number(range)} />
          <div className="legend">
            <span>
              <i /> Tasks completed
            </span>
            <span>
              <i /> Habits checked
            </span>
          </div>
        </Panel>
        <Panel
          title="Current streak"
          subtitle="Showing up makes the difference"
          className="streak-panel"
        >
          <div className="streak-value">
            <span className="streak-flame">
              <Flame size={31} fill="#f59e0b" strokeWidth={1.5} />
            </span>
            <div>
              <strong>{streak(data)} days</strong>
              <span>Progress streak</span>
            </div>
          </div>
          <div className="streak-week">
            {week.map((day) => (
              <div key={day}>
                <span>{dateLabel(day, { weekday: 'short' }).slice(0, 2)}</span>
                <b
                  title={dateLabel(day)}
                  className={
                    (tracked.has(day) ? 'active ' : '') +
                    (day === date ? 'current' : '')
                  }
                >
                  {tracked.has(day) ? (
                    <Check size={15} strokeWidth={2.5} />
                  ) : (
                    <span>·</span>
                  )}
                </b>
              </div>
            ))}
          </div>
          <Link className="streak-link" to="/app/goals-habits?view=habits">
            <Flame size={15} /> Open habits
          </Link>
        </Panel>
        <Panel
          title="Upcoming deadlines"
          subtitle="Tasks that need your attention"
          action={<TextLink to="/app/tasks">All tasks</TextLink>}
        >
          <div className="list-stack">
            {planned.length ? (
              planned.map((task) => (
                <div className="compact-row" key={task.id}>
                  <CheckButton
                    checked={false}
                    label={'Complete ' + task.title}
                    onClick={() => void changeStatus(task, 'done')}
                  />
                  <button
                    type="button"
                    className="row-title"
                    onClick={() => onTask(task)}
                  >
                    <strong>{task.title}</strong>
                    <span>{task.category}</span>
                  </button>
                  <span className={'pill ' + task.priority.toLowerCase()}>
                    {task.priority}
                  </span>
                  <span className="row-date">
                    {task.due === date
                      ? 'Today'
                      : task.due! < date
                        ? 'Overdue'
                        : dateLabel(task.due)}
                  </span>
                </div>
              ))
            ) : (
              <Empty
                title="You’re caught up"
                detail="Scheduled tasks will appear here."
              />
            )}
          </div>
        </Panel>
        <Panel
          title="Active goals"
          subtitle="Keep the bigger picture in view"
          action={<TextLink to="/app/goals-habits">All goals</TextLink>}
        >
          <div className="dashboard-goals">
            {goals.length ? (
              goals.map((goal) => (
                <Link
                  className="mini-goal"
                  key={goal.id}
                  to="/app/goals-habits"
                >
                  <span
                    className="tile-icon purple"
                    style={{ color: goal.color }}
                  >
                    <Target size={17} />
                  </span>
                  <div>
                    <strong>{goal.title}</strong>
                    <Meter
                      value={percent(goal.current, goal.target)}
                      color={goal.color}
                    />
                  </div>
                  <span>{percent(goal.current, goal.target)}%</span>
                </Link>
              ))
            ) : (
              <Empty
                title="No active goals"
                detail="Set a target to see your progress here."
              />
            )}
          </div>
        </Panel>
        <Panel
          title="Recent activity"
          subtitle="Your latest completions"
          className="activity-panel"
        >
          <div className="list-stack">
            {history.length ? (
              history.map((item) => (
                <div className="compact-row" key={item.id}>
                  <span className="tile-icon green">
                    {item.detail.startsWith('Task') ? (
                      <CheckCircle2 size={17} />
                    ) : (
                      <Zap size={17} />
                    )}
                  </span>
                  <div className="row-title">
                    <strong>{item.title}</strong>
                    <span>{item.detail}</span>
                  </div>
                  <span className="row-date">{dateLabel(item.date)}</span>
                </div>
              ))
            ) : (
              <Empty
                title="No activity yet"
                detail="Completed tasks and focus sessions will appear here."
                action={<CircleDashed size={18} />}
              />
            )}
          </div>
        </Panel>
      </div>
    </div>
  )
}
