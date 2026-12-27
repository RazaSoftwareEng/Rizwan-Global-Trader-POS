import { CalendarDays, ChevronDown } from 'lucide-react'
import { PERIODS } from '../lib/periods'
import { today } from '../lib/format'

// Period select + date inputs for "Date range"; extra controls (search, download) go in children.
export default function PeriodFilter({ period, range, setPeriod, setRange, children }) {
  return (
    <div className="card filter-bar">
      <label className="period-select">
        <CalendarDays size={16} aria-hidden="true" />
        <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period">
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </label>
      {period === 'custom' && (
        <div className="date-range">
          <input type="date" className="input" value={range.from} max={today()} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          <span className="text-muted">to</span>
          <input type="date" className="input" value={range.to} max={today()} onChange={(e) => setRange({ ...range, to: e.target.value })} />
        </div>
      )}
      {children}
    </div>
  )
}
