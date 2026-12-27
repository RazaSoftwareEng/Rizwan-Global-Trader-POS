import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FileText, Plus, ReceiptText, Search } from 'lucide-react'
import { DOC_TYPES, getDefaultCompany, listCustomers, listDocuments } from '../lib/api'
import { formatDate, money, today } from '../lib/format'
import { inRange, usePeriodParams } from '../lib/periods'
import PeriodFilter from '../components/PeriodFilter'
import ReportDownload from '../components/ReportDownload'
import { EmptyState, ErrorBanner, Loading, PageHeader, StatusBadge } from '../components/ui'
import { useAuth } from '../auth/AuthProvider'

const FILTERS = {
  invoice: [
    { value: 'all', label: 'All' },
    { value: 'unpaid', label: 'Unpaid' },
    { value: 'paid', label: 'Paid' },
  ],
  quotation: [
    { value: 'all', label: 'All' },
    { value: 'open', label: 'Open' },
    { value: 'converted', label: 'Converted' },
  ],
}

export default function DocumentList({ type }) {
  const t = DOC_TYPES[type]
  const navigate = useNavigate()
  const { isAdmin } = useAuth()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [searchParams] = useSearchParams()
  const [q, setQ] = useState(searchParams.get('q') ?? '')
  const [status, setStatus] = useState('all')
  const { period, range, setPeriod, setRange, valid, label } = usePeriodParams('all')
  const [extra, setExtra] = useState({ customers: [], company: null })

  useEffect(() => {
    listDocuments(type).then(setRows).catch((e) => setError(e.message))
    Promise.all([listCustomers(), getDefaultCompany()])
      .then(([customers, company]) => setExtra({ customers, company }))
      .catch(() => {})
  }, [type])

  const filtered = useMemo(() => {
    if (!rows) return []
    const needle = q.trim().toLowerCase()
    return rows
      .filter(
        (r) =>
          valid &&
          inRange(r.date, range) &&
          (status === 'all' || r.status === status) &&
          (!needle || r.no.toLowerCase().includes(needle) || r.customers?.name?.toLowerCase().includes(needle)),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  }, [rows, q, status, range, valid])

  // Newest day first; each day gets a header row with its count and total
  const groups = useMemo(() => {
    const out = []
    for (const r of filtered) {
      const last = out[out.length - 1]
      if (last && last.date === r.date) last.rows.push(r)
      else out.push({ date: r.date, rows: [r] })
    }
    return out.map((g) => ({ ...g, total: g.rows.reduce((s, r) => s + Number(r.total), 0) }))
  }, [filtered])

  const reportData = useMemo(
    () => (type === 'invoice' ? { invoices: filtered, quotations: [], customers: extra.customers } : null),
    [type, filtered, extra.customers],
  )
  const dayName = (d) => (d === today() ? 'Today' : d === yesterday() ? 'Yesterday' : new Date(`${d}T00:00`).toLocaleDateString('en-GB', { weekday: 'long' }))

  const filteredTotal = filtered.reduce((s, r) => s + Number(r.total), 0)
  const Icon = type === 'invoice' ? ReceiptText : FileText

  return (
    <>
      <PageHeader
        title={t.plural}
        subtitle={
          type === 'invoice' ? 'Bills issued to your customers.' : 'Price offers you can convert into invoices.'
        }
        actions={
          <Link to={`${t.path}/new`} className="btn btn-primary">
            <Plus size={16} /> New {t.label.toLowerCase()}
          </Link>
        }
      />

      <PeriodFilter period={period} range={range} setPeriod={setPeriod} setRange={setRange}>
        <span className="text-secondary period-caption">{label}</span>
        {type === 'invoice' && (
          <ReportDownload data={reportData} company={extra.company} range={range} periodLabel={label} disabled={!valid || !rows} />
        )}
      </PeriodFilter>

      <ErrorBanner message={!valid ? 'Choose a start date that is on or before the end date.' : error} />

      <div className="card card-flush">
        <div className="toolbar">
          <div className="input-icon toolbar-search">
            <Search size={16} />
            <input
              className="input"
              placeholder={`Search by ${t.label.toLowerCase()} # or customer`}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="segmented">
            {FILTERS[type].map((f) => (
              <button key={f.value} className={status === f.value ? 'active' : ''} onClick={() => setStatus(f.value)}>
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {!rows && !error && <Loading />}

        {rows && rows.length === 0 && (
          <EmptyState
            icon={Icon}
            title={`No ${t.plural.toLowerCase()} yet`}
            text={`Create your first ${t.label.toLowerCase()} to see it here.`}
            action={
              <Link to={`${t.path}/new`} className="btn btn-primary btn-sm">
                <Plus size={15} /> New {t.label.toLowerCase()}
              </Link>
            }
          />
        )}

        {rows && rows.length > 0 && filtered.length === 0 && (
          <EmptyState icon={Search} title="No matches" text="Try a different period, search or filter." />
        )}

        {filtered.length > 0 && (
          <table className="table">
            <thead>
              <tr>
                <th>{t.label} #</th>
                <th>Customer</th>
                <th>Date</th>
                {isAdmin && <th>Created by</th>}
                <th>Status</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.date} className="day-group">
                <tr className="day-row">
                  <td colSpan={isAdmin ? 5 : 4}>
                    <span className="day-date">{formatDate(g.date)}</span>
                    <span className="day-name">{dayName(g.date)}</span>
                    <span className="day-count">
                      {g.rows.length} {g.rows.length === 1 ? t.label.toLowerCase() : t.plural.toLowerCase()}
                    </span>
                  </td>
                  <td className="num day-total">{money(g.total)}</td>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.id} className="row-link" onClick={() => navigate(`${t.path}/${r.id}`)}>
                    <td className="strong">{r.no}</td>
                    <td>{r.customers?.name}</td>
                    <td className="text-secondary">{formatDate(r.date)}</td>
                    {isAdmin && <td className="text-secondary">{r.created_by_name ?? '—'}</td>}
                    <td>
                      <StatusBadge status={r.status} />
                      {r.status === 'unpaid' && r.due_date && <span className="due-note">Due {formatDate(r.due_date)}</span>}
                    </td>
                    <td className="num strong">{money(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr>
                <td colSpan={isAdmin ? 5 : 4} className="text-secondary">
                  {filtered.length} {filtered.length === 1 ? t.label.toLowerCase() : t.plural.toLowerCase()}
                </td>
                <td className="num strong">{money(filteredTotal)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </>
  )
}

function yesterday() {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
