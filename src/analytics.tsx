import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, Download, Printer } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { printWorkspace, saveInAndroidWorkspace } from './android-workspace'
import {
  analyticsRows,
  weekYear,
  type AnalyticsGrouping,
  type AnalyticsRow,
} from './daily-progress'
import { useCurrentDay } from './daily-tracker'
import { dateLabel, today, type Data } from './model'
import { useStore } from './store'
import { Button, Empty, PageTitle, Panel, Select } from './ui'
import { WeeklyReview } from './weekly-review'
import './tracker-views.css'

const csvCell = (value: unknown) => {
  const raw =
    typeof value === 'object' && value !== null
      ? JSON.stringify(value)
      : String(value ?? '')
  const text =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? "'" + raw : raw
  return '"' + text.replaceAll('"', '""') + '"'
}
function download(name: string, text: string, type: string) {
  if (saveInAndroidWorkspace(name, text)) return
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export const exportWorkspace = (data: Data) =>
  download(
    'progressflow-workspace-' + today() + '.json',
    JSON.stringify(data, null, 2),
    'application/json',
  )

const groupings = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
] as const

function monthName(month: number) {
  return dateLabel('2000-' + String(month).padStart(2, '0') + '-01', {
    month: 'long',
  })
}

function pointLabel(row: AnalyticsRow, grouping: AnalyticsGrouping) {
  if (row.week) return 'Week ' + row.week
  return grouping === 'monthly'
    ? dateLabel(row.start, { month: 'long' })
    : dateLabel(row.start, { weekday: 'long', month: 'short', day: 'numeric' })
}

function axisLabel(row: AnalyticsRow, grouping: AnalyticsGrouping) {
  if (row.week) return 'W' + row.week
  return grouping === 'monthly'
    ? dateLabel(row.start, { month: 'short' })
    : String(Number(row.start.slice(8)))
}

const progressTicks = [100, 75, 50, 25, 0]
const restLabel = (count: number) =>
  count + (count === 1 ? ' rest day' : ' rest days')

function ProgressBars({
  rows,
  grouping,
  label,
  date,
}: {
  rows: AnalyticsRow[]
  grouping: AnalyticsGrouping
  label: string
  date: string
}) {
  const [selectedPeriod, setSelectedPeriod] = useState<string>()
  const scroll = useRef<HTMLDivElement>(null)
  const bars = useRef<HTMLDivElement>(null)
  const points = grouping === 'monthly' ? rows : [...rows].reverse()
  const daily = grouping === 'daily'
  const activePoint =
    points.find((row) => row.start === selectedPeriod) ??
    points.filter((row) => row.total > 0 || row.restDays > 0).at(-1) ??
    points.filter((row) => row.start <= date).at(-1) ??
    points[0]
  const activeIndex = points.indexOf(activePoint)
  const activeLabel = pointLabel(activePoint, grouping)
  const activeIsRest = daily && activePoint.restDays > 0
  const activeDates = activePoint.week
    ? dateLabel(activePoint.start) + ' – ' + dateLabel(activePoint.end)
    : null

  useEffect(() => {
    const viewport = scroll.current
    const bar = bars.current?.children.item(activeIndex)
    if (!viewport || !bar) return
    const outside = viewport.getBoundingClientRect()
    const inside = bar.getBoundingClientRect()
    if (inside.right > outside.right)
      viewport.scrollLeft += inside.right - outside.right
    else if (inside.left < outside.left)
      viewport.scrollLeft -= outside.left - inside.left
  }, [activeIndex])

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowLeft':
        next = Math.max(0, index - 1)
        break
      case 'ArrowRight':
        next = Math.min(points.length - 1, index + 1)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = points.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    const target = bars.current?.children.item(next)
    if (target instanceof HTMLButtonElement) target.focus()
  }

  return (
    <div className="report-graph" data-grouping={grouping}>
      <div
        className="report-plot"
        role="group"
        aria-label={label + ' progress bar graph'}
      >
        <div className="report-axis" aria-hidden="true">
          {progressTicks.map((tick) => (
            <span key={tick} style={{ top: 100 - tick + '%' }}>
              {tick}%
            </span>
          ))}
        </div>
        <div className="report-chart-scroll" ref={scroll}>
          <div
            className="report-chart-content"
            style={{
              minWidth: points.length * (grouping === 'daily' ? 27 : 38),
            }}
          >
            <div className="report-grid-lines" aria-hidden="true" />
            <div
              className="report-bars"
              ref={bars}
              style={{
                gridTemplateColumns:
                  'repeat(' + points.length + ', minmax(0, 1fr))',
              }}
            >
              {points.map((point, index) => {
                const name = pointLabel(point, grouping)
                const isRest = daily && point.restDays > 0
                const completion =
                  point.percentage === null
                    ? 'no tasks scheduled'
                    : point.percentage +
                      '%, ' +
                      point.completed +
                      ' of ' +
                      point.total +
                      ' tasks completed'
                const details =
                  name +
                  ', ' +
                  (isRest
                    ? 'rest day, excluded from efficiency'
                    : completion +
                      (point.restDays ? ', ' + restLabel(point.restDays) : ''))
                const style = isRest
                  ? ' report-bar-rest'
                  : point.percentage === null
                    ? ' report-bar-missing'
                    : point.percentage === 0
                      ? ' report-bar-zero'
                      : ''

                return (
                  <button
                    key={point.start}
                    type="button"
                    className="report-bar"
                    data-rest={point.restDays > 0 ? 'true' : undefined}
                    aria-label={details}
                    title={details}
                    aria-pressed={index === activeIndex}
                    tabIndex={index === activeIndex ? 0 : -1}
                    onFocus={() => setSelectedPeriod(point.start)}
                    onClick={() => setSelectedPeriod(point.start)}
                    onKeyDown={(event) => moveFocus(event, index)}
                  >
                    <span className="report-bar-plot" aria-hidden="true">
                      <span
                        className={'report-bar-fill' + style}
                        style={{ height: (point.percentage ?? 0) + '%' }}
                      />
                    </span>
                    <span className="report-bar-label" aria-hidden="true">
                      {axisLabel(point, grouping)}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
      {points.some((point) => point.restDays > 0) && (
        <p className="report-rest-legend">
          <i aria-hidden="true" />
          {daily ? 'Rest day' : 'Contains rest days'}
        </p>
      )}
      <div className="report-chart-detail">
        <div className="report-chart-values" aria-live="polite">
          {activeIsRest ? (
            <strong className="report-rest-label">Rest day</strong>
          ) : (
            <strong className="report-chart-percent">
              {activePoint.percentage === null
                ? '—'
                : activePoint.percentage + '%'}
            </strong>
          )}
          <div>
            <p className="report-chart-name">
              {activeLabel}
              {activeDates && ' · ' + activeDates}
            </p>
            <p>
              {activeIsRest
                ? 'Excluded from efficiency'
                : activePoint.total
                  ? activePoint.completed +
                    ' of ' +
                    activePoint.total +
                    ' tasks completed'
                  : 'No tasks scheduled'}
            </p>
            {!daily && activePoint.restDays > 0 && (
              <p className="report-rest-count">
                {restLabel(activePoint.restDays)}
              </p>
            )}
          </div>
        </div>
        {grouping === 'daily' && (
          <Link
            className="text-link print-hide"
            to={'/app/daily?date=' + activePoint.start}
          >
            Open checklist
          </Link>
        )}
      </div>
    </div>
  )
}

export function Analytics() {
  const { data, notify } = useStore()
  const [search] = useSearchParams()
  const date = useCurrentDay()
  const currentMonth = date.slice(0, 7)
  const requestedMonth = search.get('month')
  const initialMonth =
    requestedMonth &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) &&
    requestedMonth <= currentMonth
      ? requestedMonth
      : currentMonth
  const [grouping, setGrouping] = useState<AnalyticsGrouping>('daily')
  const [chosenYear, setChosenYear] = useState<number | null>(
    initialMonth === currentMonth ? null : Number(initialMonth.slice(0, 4)),
  )
  const [chosenMonth, setChosenMonth] = useState<number | null>(
    initialMonth === currentMonth ? null : Number(initialMonth.slice(5)),
  )

  const calendarYear = Number(currentMonth.slice(0, 4))
  const defaultYear = grouping === 'weekly' ? weekYear(date) : calendarYear
  const year =
    grouping === 'weekly'
      ? (chosenYear ?? defaultYear)
      : Math.min(chosenYear ?? defaultYear, calendarYear)
  const yearOf =
    grouping === 'weekly' ? weekYear : (day: string) => Number(day.slice(0, 4))
  const firstRoutineYear = data.daily_routines.reduce(
    (earliest, routine) => Math.min(earliest, yearOf(routine.starts_on)),
    defaultYear,
  )
  const yearChoices = [
    ...new Set([
      year,
      defaultYear,
      ...data.daily_tasks.map((task) => yearOf(task.day)),
      ...data.daily_rest_days
        .filter(({ day }) => day <= date)
        .map(({ day }) => yearOf(day)),
      ...Array.from(
        { length: defaultYear - firstRoutineYear + 1 },
        (_, index) => firstRoutineYear + index,
      ),
    ]),
  ]
    .sort((a, b) => b - a)
    .map(String)
  const monthLimit = year === calendarYear ? Number(currentMonth.slice(5)) : 12
  const month = Math.min(
    chosenMonth ?? Number(currentMonth.slice(5)),
    monthLimit,
  )
  const rows = analyticsRows(data, grouping, year, month, date)
  const active = groupings.find((group) => group.value === grouping)!
  const periodLabel =
    grouping === 'daily' ? monthName(month) + ' ' + year : String(year)

  function exportCsv() {
    const values = [
      [
        'Period',
        'Start',
        'End',
        'Completed',
        'Total',
        'Efficiency (%)',
        'Rest days',
      ],
      ...rows.map((row) => [
        row.week
          ? 'Week ' + row.week
          : grouping === 'monthly'
            ? dateLabel(row.start, { month: 'long' })
            : row.start,
        row.start,
        row.end,
        row.completed,
        row.total,
        row.percentage,
        row.restDays,
      ]),
    ]
    const csv = values.map((row) => row.map(csvCell).join(',')).join('\r\n')
    download(
      'progressflow-report-' + grouping + '-' + date + '.csv',
      csv,
      'text/csv;charset=utf-8',
    )
    notify('CSV report downloaded')
  }

  return (
    <div className="analytics-page tracker-analytics">
      <PageTitle
        title="Analytics"
        description="Efficiency for your Daily Tracker checklist."
        action={
          <details className="report-export print-hide">
            <summary className="button button-secondary">
              Export <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div className="report-export-actions">
              <Button icon={Download} onClick={exportCsv}>
                Export CSV
              </Button>
              <Button icon={Printer} onClick={printWorkspace}>
                Export PDF
              </Button>
            </div>
          </details>
        }
      />
      <Panel className="report-panel">
        <div className="report-controls print-hide">
          <div className="segmented" role="group" aria-label="Analytics view">
            {groupings.map((group) => (
              <button
                key={group.value}
                type="button"
                aria-pressed={grouping === group.value}
                onClick={() => setGrouping(group.value)}
              >
                {group.label}
              </button>
            ))}
          </div>
          <div className="report-date-controls">
            {grouping === 'daily' && (
              <Select
                label="Report month"
                value={String(month)}
                onChange={(value) => setChosenMonth(Number(value))}
                choices={Array.from({ length: monthLimit }, (_, index) => ({
                  value: String(index + 1),
                  label: monthName(index + 1),
                }))}
              />
            )}
            <Select
              label="Report year"
              value={String(year)}
              onChange={(value) => setChosenYear(Number(value))}
              choices={yearChoices}
            />
          </div>
        </div>
        <div className="report-period">
          <h2>{active.label} efficiency</h2>
          <p>
            {periodLabel}
            {grouping === 'weekly' && ' · Weeks start Monday'}
          </p>
        </div>
        {rows.length ? (
          <ProgressBars
            key={grouping + periodLabel}
            rows={rows}
            grouping={grouping}
            label={active.label}
            date={date}
          />
        ) : (
          <Empty
            title="No dates in this period"
            detail="Choose another month or year to see progress."
          />
        )}
        <p className="report-note">
          Efficiency is completed tasks ÷ scheduled tasks. Rest days are
          excluded. Dashed markers show periods with no scheduled tasks.
        </p>
      </Panel>
      <WeeklyReview data={data} date={date} />
    </div>
  )
}
