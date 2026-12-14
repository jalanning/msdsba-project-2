import { useEffect, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'

type DashboardRow = Record<string, unknown>

type ReportState = {
  rows: DashboardRow[]
  loading: boolean
  error: string
  loaded: boolean
}

const reports = [
  { id: 'best-customers', title: 'Best customers', description: 'Completed flooring projects with paid bills, ranked by amount paid.' },
  { id: 'window-shoppers', title: 'Window shoppers', description: 'Clients with at least three flooring requests and no accepted quotes.' },
  { id: 'monthly-sales', title: 'Flooring sales by month', description: 'Accepted quotes for a month and year you choose.' },
  { id: 'inactive-clients', title: 'Registered but inactive clients', description: 'Registered clients who have not submitted a flooring request.' },
  { id: 'largest-projects', title: 'Largest flooring projects', description: 'Completed projects tied for the most installed square footage.' },
  { id: 'popular-materials', title: 'Most popular flooring materials', description: 'Installed square footage by catalog flooring product.' },
  { id: 'material-cost-analysis', title: 'Material cost analysis', description: 'Completed projects where material usage exceeded the estimate by at least 10%.' },
  { id: 'overdue-bills', title: 'Overdue bills', description: 'Unpaid bills issued more than seven days ago.' },
  { id: 'problem-customers', title: 'Problem customers', description: 'Clients with at least two overdue bills and no overdue bill paid within seven days of becoming overdue.' },
  { id: 'excellent-customers', title: 'Excellent customers', description: 'Clients whose latest bill for every order was paid within 24 hours.' },
] as const

const months = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

async function fetchReport(
  reportId: string,
  token: string,
  year?: string,
  month?: string,
): Promise<DashboardRow[]> {
  const query = reportId === 'monthly-sales'
    ? `?year=${encodeURIComponent(year ?? '')}&month=${encodeURIComponent(month ?? '')}`
    : ''
  const response = await fetch(`http://localhost:5050/api/admin/dashboard/${reportId}${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const result: { data?: DashboardRow[]; error?: string } = await response.json()
  if (!response.ok || !Array.isArray(result.data)) {
    throw new Error(result.error || `Unable to load report (${response.status}).`)
  }
  return result.data
}

function formatColumnName(column: string): string {
  return column.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
}

function formatCell(column: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))) {
    const number = Number(value)
    if (/Amount|Cost|Price|Paid|Due/.test(column)) {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(number)
    }
    if (/SquareFootage|Quantity/.test(column)) return `${number.toLocaleString(undefined, { maximumFractionDigits: 2 })} sq ft`
    if (/Percentage/.test(column)) return `${number.toFixed(2)}%`
    if (/Hours$/.test(column)) return `${number.toFixed(2)} hours`
    return number.toLocaleString()
  }
  if (typeof value === 'string' && /Date/.test(column) && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const date = value.slice(0, 10)
    return new Date(`${date}T00:00:00`).toLocaleDateString()
      + (value.length > 10 ? `, ${value.slice(11, 16)}` : '')
  }
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function DashboardTable({ rows }: { rows: DashboardRow[] }) {
  if (rows.length === 0) return <p>No results found.</p>

  const columns = Object.keys(rows[0])
  return (
    <div className="dashboard-table-scroll">
      <table className="dashboard-table">
        <thead>
          <tr>{columns.map(column => <th key={column} scope="col">{formatColumnName(column)}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {columns.map(column => <td key={column}>{formatCell(column, row[column])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AnnaDashboardPage() {
  const [reportState, setReportState] = useState<Record<string, ReportState>>({})
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [month, setMonth] = useState(String(new Date().getMonth() + 1))

  useEffect(() => {
    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      for (const report of reports) {
        setReportState(previous => ({
          ...previous,
          [report.id]: {
            rows: [],
            loading: false,
            error: 'Your admin session has expired. Please log in again.',
            loaded: true,
          },
        }))
      }
      return
    }

    let active = true
    for (const report of reports) {
      if (report.id === 'monthly-sales') continue
      setReportState(previous => ({
        ...previous,
        [report.id]: { rows: [], loading: true, error: '', loaded: false },
      }))
      void fetchReport(report.id, token)
        .then(rows => {
          if (active) {
            setReportState(previous => ({
              ...previous,
              [report.id]: { rows, loading: false, error: '', loaded: true },
            }))
          }
        })
        .catch(error => {
          if (active) {
            setReportState(previous => ({
              ...previous,
              [report.id]: {
                rows: [],
                loading: false,
                error: error instanceof Error ? error.message : 'Unable to load report.',
                loaded: true,
              },
            }))
          }
        })
    }
    return () => { active = false }
  }, [])

  async function loadMonthlySales(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      setReportState(previous => ({
        ...previous,
        'monthly-sales': { rows: [], loading: false, error: 'Your admin session has expired. Please log in again.', loaded: true },
      }))
      return
    }

    setReportState(previous => ({
      ...previous,
      'monthly-sales': { rows: [], loading: true, error: '', loaded: false },
    }))
    try {
      const rows = await fetchReport('monthly-sales', token, year, month)
      setReportState(previous => ({
        ...previous,
        'monthly-sales': { rows, loading: false, error: '', loaded: true },
      }))
    } catch (error) {
      setReportState(previous => ({
        ...previous,
        'monthly-sales': {
          rows: [],
          loading: false,
          error: error instanceof Error ? error.message : 'Unable to load report.',
          loaded: true,
        },
      }))
    }
  }

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title="Dashboard"
      description="Explore customer, installation, material, and billing insights."
    >
      <div className="dashboard-report-grid">
        {reports.map(report => {
          const state = reportState[report.id]
          return (
            <section aria-labelledby={`dashboard-${report.id}`} className="dashboard-report" key={report.id}>
              <h2 id={`dashboard-${report.id}`}>{report.title}</h2>
              <p>{report.description}</p>
              {report.id === 'monthly-sales' && (
                <form className="dashboard-period-form" onSubmit={event => void loadMonthlySales(event)}>
                  <label>
                    Month
                    <select onChange={event => setMonth(event.target.value)} required value={month}>
                      {months.map((name, index) => (
                        <option key={name} value={String(index + 1)}>{name}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Year
                    <input
                      max="9998"
                      min="1000"
                      onChange={event => setYear(event.target.value)}
                      required
                      type="number"
                      value={year}
                    />
                  </label>
                  <button className="button button-primary" disabled={state?.loading} type="submit">
                    {state?.loading ? 'Loading…' : 'View sales'}
                  </button>
                </form>
              )}
              {state?.loading && <p aria-live="polite">Loading results…</p>}
              {state?.error && <p aria-live="polite" className="form-message">{state.error}</p>}
              {state?.loaded && !state.error && <DashboardTable rows={state.rows} />}
              {report.id === 'monthly-sales' && !state?.loaded && !state?.loading && (
                <p>Choose a month and year to view accepted quotes.</p>
              )}
              {!state && report.id !== 'monthly-sales' && (
                <p aria-live="polite">Loading results…</p>
              )}
            </section>
          )
        })}
      </div>
      <p className="actions">
        <Link className="button button-primary" to="/admin/requests">View client requests</Link>
        <Link className="button button-secondary" to="/admin/orders">Manage orders</Link>
      </p>
    </WorkspacePage>
  )
}

export default AnnaDashboardPage
