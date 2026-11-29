import { useState } from 'react'
import { CalendarOff, X } from 'lucide-react'
import { allWeekdays, isRestDay, restDayCounts } from './daily-progress'
import { dateLabel } from './model'
import { useStore } from './store'
import { Button, Field, IconButton, Modal } from './ui'

const weekdayNames = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

export function WeekdayPicker({
  label,
  days,
  onChange,
  disabled = false,
}: {
  label: string
  days: readonly number[]
  onChange: (days: number[]) => void
  disabled?: boolean
}) {
  return (
    <fieldset className="weekday-picker" disabled={disabled}>
      <legend>{label}</legend>
      <div>
        {allWeekdays.map((day) => (
          <button
            key={day}
            type="button"
            aria-label={weekdayNames[day]}
            aria-pressed={days.includes(day)}
            onClick={() =>
              onChange(
                days.includes(day)
                  ? days.filter((value) => value !== day)
                  : [...days, day],
              )
            }
          >
            {weekdayNames[day].slice(0, 3)}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function RestDaySummary({ today }: { today: string }) {
  const { data } = useStore()
  const { weekly, monthly } = restDayCounts(data, today)
  return (
    <div className="rest-day-summary" role="group" aria-label="Rest days taken">
      <span>
        <CalendarOff size={15} aria-hidden="true" /> Rest days taken
      </span>
      <dl>
        <div>
          <dt>This week</dt>
          <dd>{weekly}</dd>
        </div>
        <div>
          <dt>This month</dt>
          <dd>{monthly}</dd>
        </div>
      </dl>
    </div>
  )
}

export function RestDaysButton({
  today,
  selectedDay,
}: {
  today: string
  selectedDay: string
}) {
  const { data, setRestDay, notify } = useStore()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(selectedDay)
  const [saving, setSaving] = useState(false)
  const upcoming = data.daily_rest_days
    .filter(({ day }) => day >= today)
    .sort((a, b) => a.day.localeCompare(b.day))
  const planned = isRestDay(data, date)

  async function save(day: string, plan: boolean) {
    setSaving(true)
    if (await setRestDay(day, plan))
      notify(plan ? 'Rest day saved' : 'Rest day removed')
    setSaving(false)
  }

  return (
    <>
      <Button
        icon={CalendarOff}
        onClick={() => {
          setDate(selectedDay)
          setOpen(true)
        }}
      >
        Rest days
      </Button>
      {open && (
        <Modal
          title="Rest days"
          description="Choose a date to exclude from Daily Tracker efficiency."
          onClose={() => {
            if (!saving) setOpen(false)
          }}
        >
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault()
              if (!saving && date) void save(date, !planned)
            }}
          >
            <Field label="Rest date">
              <input
                type="date"
                value={date}
                required
                disabled={saving}
                onChange={(event) => setDate(event.target.value)}
              />
            </Field>
            <div>
              <Button
                type="submit"
                variant={planned ? 'secondary' : 'primary'}
                disabled={saving || !date}
              >
                {planned ? 'Remove rest day' : 'Mark rest day'}
              </Button>
            </div>
          </form>
          {upcoming.length > 0 && (
            <ul className="planned-rest-list">
              {upcoming.map(({ day }) => (
                <li key={day}>
                  <span>{dateLabel(day, { dateStyle: 'full' })}</span>
                  <IconButton
                    icon={X}
                    label={
                      'Cancel rest day for ' +
                      dateLabel(day, { dateStyle: 'full' })
                    }
                    disabled={saving}
                    onClick={() => void save(day, false)}
                  />
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </>
  )
}
