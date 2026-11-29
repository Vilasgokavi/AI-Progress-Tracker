import { dailyCompletionStatus, type dailyProgress } from './daily-progress'
import { DailyEfficiencyCards } from './daily-tracker'
import { dateLabel } from './model'
import { Meter } from './ui'

type Period = ReturnType<typeof dailyProgress>['weekly']

function PeriodBars({
  period,
  selected,
  showWeekdays = false,
}: {
  period: Period
  selected: string
  showWeekdays?: boolean
}) {
  if (!period.days.length) return <div className="meter" aria-hidden="true" />

  return (
    <div
      className="calendar-efficiency-bars"
      role="img"
      aria-label={
        showWeekdays ? 'Weekly completion by day' : 'Monthly completion by day'
      }
      style={{
        gridTemplateColumns:
          'repeat(' + period.days.length + ', minmax(0, 1fr))',
      }}
    >
      {period.days.map((point) => {
        const description = point.total
          ? point.completed + ' of ' + point.total + ' completed'
          : 'No tasks scheduled'
        return (
          <div
            key={point.day}
            data-completion={dailyCompletionStatus(point)}
            className={
              'calendar-efficiency-point' +
              (point.day === selected ? ' current' : '')
            }
            title={dateLabel(point.day) + ' · ' + description}
          >
            <span className="calendar-efficiency-track">
              <span style={{ height: (point.percentage ?? 0) + '%' }} />
            </span>
            {showWeekdays && (
              <small>{dateLabel(point.day, { weekday: 'narrow' })}</small>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function CalendarEfficiency({
  stats,
  date,
  currentDay,
}: {
  stats: ReturnType<typeof dailyProgress>
  date: string
  currentDay: string
}) {
  return (
    <section
      className="calendar-efficiency"
      aria-label="Daily Tracker efficiency"
    >
      <DailyEfficiencyCards
        stats={stats}
        date={date}
        currentDay={currentDay}
        visuals={{
          daily:
            stats.daily.percentage === null ? (
              <div className="meter" aria-hidden="true" />
            ) : (
              <Meter value={stats.daily.percentage} />
            ),
          weekly: (
            <PeriodBars period={stats.weekly} selected={date} showWeekdays />
          ),
          monthly: <PeriodBars period={stats.monthly} selected={date} />,
        }}
      />
    </section>
  )
}
