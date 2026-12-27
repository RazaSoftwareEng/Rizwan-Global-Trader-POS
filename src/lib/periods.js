// Date-period filter (Today / This week / This month / ... / Date range),
// kept in the URL so Back returns to the same view.
import { useSearchParams } from 'react-router-dom'
import { formatDate, today } from './format'

const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const PERIODS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'lastmonth', label: 'Last month' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Date range' },
]

export function rangeFor(period) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  switch (period) {
    case 'today':
      return { from: today(), to: today() }
    case 'yesterday': {
      const d = ymd(new Date(y, m, now.getDate() - 1))
      return { from: d, to: d }
    }
    case 'week': {
      // Week starts on Monday
      const offset = (now.getDay() + 6) % 7
      return { from: ymd(new Date(y, m, now.getDate() - offset)), to: today() }
    }
    case 'lastmonth':
      return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) }
    case 'year':
      return { from: `${y}-01-01`, to: today() }
    case 'all':
      return { from: '2000-01-01', to: '2999-12-31' }
    default: // month
      return { from: ymd(new Date(y, m, 1)), to: today() }
  }
}

// Human label for a period, e.g. "Today · 27 Dec 2026" or "1 Dec 2026 – 27 Dec 2026"
export function periodLabelFor(period, range) {
  if (period === 'all') return 'All time'
  const dates = range.from === range.to ? formatDate(range.from) : `${formatDate(range.from)} – ${formatDate(range.to)}`
  const name = PERIODS.find((p) => p.value === period)?.label
  return name && period !== 'custom' ? `${name} · ${dates}` : dates
}

export function usePeriodParams(defaultPeriod = 'month') {
  const [params, setParams] = useSearchParams()
  const period = PERIODS.some((p) => p.value === params.get('period')) ? params.get('period') : defaultPeriod
  const range =
    period === 'custom' ? { from: params.get('from') || today(), to: params.get('to') || today() } : rangeFor(period)

  const setPeriod = (p) =>
    setParams(p === 'custom' ? { period: p, from: range.from, to: range.to } : { period: p }, { replace: true })
  const setRange = (r) => setParams({ period: 'custom', from: r.from, to: r.to }, { replace: true })

  return {
    period,
    range,
    setPeriod,
    setRange,
    query: params.toString(),
    valid: range.from <= range.to,
    label: periodLabelFor(period, range),
  }
}

export const inRange = (date, { from, to }) => date >= from && date <= to
