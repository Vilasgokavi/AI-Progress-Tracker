import { useSearchParams } from 'react-router-dom'
import { Goals } from './goals'
import { Habits } from './habits'
import { PageTitle } from './ui'
import './tracker-views.css'

export function GoalsAndHabits() {
  const [search, setSearch] = useSearchParams()
  const habits = search.get('view') === 'habits'

  return (
    <div className="goals-habits-page">
      <PageTitle
        title="Goals & habits"
        description="Set targets and check off your routines."
      />
      <div
        className="segmented section-tabs"
        role="group"
        aria-label="Tracker view"
      >
        <button
          type="button"
          aria-pressed={!habits}
          onClick={() => setSearch({})}
        >
          Goals
        </button>
        <button
          type="button"
          aria-pressed={habits}
          onClick={() => setSearch({ view: 'habits' })}
        >
          Habits
        </button>
      </div>
      {habits ? <Habits /> : <Goals />}
    </div>
  )
}
