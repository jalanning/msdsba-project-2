import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { adminOrdersLoader, type OrderStatus } from '../../loaders/ordersLoader'
import { getQuoteTotal, type QuoteLineItem } from '../../shared/quotePricing'

const currency = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
})

const orderStatusLabels: Record<OrderStatus, string> = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const nextOrderStatuses: Record<OrderStatus, OrderStatus[]> = {
  scheduled: ['in_progress', 'completed', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
}

function isOrderStatus(value: string): value is OrderStatus {
  return value === 'scheduled'
    || value === 'in_progress'
    || value === 'completed'
    || value === 'cancelled'
}

function formatDate(value: string | null): string {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString() : 'Not set'
}

function getQuotedMaterialCoverageSqft(item: QuoteLineItem): number {
  if (item.unit === 'sq ft') {
    return Number(item.quantity)
  }
  return Number((Number(item.quantity) * Number(item.catalog_square_footage_per_unit)).toFixed(2))
}

function AnnaOrdersPage() {
  const orders = useLoaderData<typeof adminOrdersLoader>()
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [messageOrderId, setMessageOrderId] = useState<number | null>(null)
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null)

  async function handleStatusSubmit(event: SubmitEvent<HTMLFormElement>, order: (typeof orders)[number]) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const status = formData.get('status')
    if (
      typeof status !== 'string'
      || !isOrderStatus(status)
      || (status !== order.status && !nextOrderStatuses[order.status].includes(status))
    ) {
      setMessageOrderId(order.id)
      setMessage('Choose a valid next status for this order.')
      return
    }

    const rawMaterialUsage = order.quote.line_items
      .filter(item => item.category === 'material')
      .map(item => {
        const installedSqft = formData.get(`installed_sqft_${item.id}`)
        const materialSqft = formData.get(`material_sqft_${item.id}`)
        return {
          line_item_id: item.id,
          actual_installed_sqft: typeof installedSqft === 'string' && installedSqft.trim() !== ''
            ? Number(installedSqft)
            : Number.NaN,
          actual_material_sqft: typeof materialSqft === 'string' && materialSqft.trim() !== ''
            ? Number(materialSqft)
            : Number.NaN,
        }
      })
    if (rawMaterialUsage.some(item =>
      !Number.isFinite(item.actual_installed_sqft)
      || item.actual_installed_sqft < 0
      || !Number.isFinite(item.actual_material_sqft)
      || item.actual_material_sqft < 0
    )) {
      setMessageOrderId(order.id)
      setMessage('Enter valid installed and consumed square footage for each material.')
      return
    }

    const actualInstallDate = formData.get('actual_install_date')
    const completionDate = formData.get('completion_date')
    const completionNotes = formData.get('completion_notes')
    if (
      typeof actualInstallDate !== 'string'
      || typeof completionDate !== 'string'
      || typeof completionNotes !== 'string'
    ) {
      setMessageOrderId(order.id)
      setMessage('Enter valid installation details.')
      return
    }

    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      setMessageOrderId(order.id)
      setMessage('Your admin session has expired. Please log in again.')
      return
    }

    setMessageOrderId(order.id)
    setMessage('')
    setUpdatingOrderId(order.id)
    try {
      const response = await fetch(`http://localhost:5050/api/orders/${order.id}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status,
          actual_install_date: actualInstallDate || null,
          completion_date: completionDate || null,
          completion_notes: completionNotes.trim(),
          material_usage: rawMaterialUsage,
        }),
      })
      const result: { data?: { status: OrderStatus }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to update order (${response.status}).`)
      }

      setMessage(`Order #${order.id} saved as ${orderStatusLabels[result.data.status]}.`)
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to update order.')
    } finally {
      setUpdatingOrderId(null)
    }
  }

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title="Orders"
      description="Track accepted quotes through installation and completion."
    >
      {orders.length === 0 ? (
        <p>No accepted quotes have generated orders yet.</p>
      ) : (
        <ul className="catalog-grid">
          {orders.map((order) => {
            const nextStatuses = nextOrderStatuses[order.status]
            const materialUsageByLineItemId = new Map(
              order.material_usage.map(item => [item.line_item_id, item]),
            )
            return (
              <li className="catalog-card" key={order.id}>
                <h2>Order #{order.id}</h2>
                <p>Client: {order.first_name} {order.last_name}</p>
                <p>Address: {order.address}</p>
                <p>
                  Request: <Link to={`/admin/requests/${order.request_id}`}>#{order.request_id}</Link>
                </p>
                <p>
                  Status: <strong className={`request-status request-status-${order.status}`}>
                    {orderStatusLabels[order.status]}
                  </strong>
                </p>
                <p>Scheduled installation date: {formatDate(order.install_date)}</p>
                <p>Actual installation date: {formatDate(order.actual_install_date)}</p>
                <p>Project completion date: {formatDate(order.completion_date)}</p>
                <p>
                  Accepted quote v{order.quote.version_number} final estimated total:{' '}
                  {currency.format(getQuoteTotal(order.quote))}
                </p>
                {order.quote.line_items.map((item) => (
                  <p key={item.id}>
                    {item.description} ({item.category}): {Number(item.quantity).toFixed(2)} {item.unit}
                    {' '}x {currency.format(Number(item.unit_price))} = {currency.format(Number(item.line_total))}
                  </p>
                ))}
                <p>Estimated material cost: {currency.format(Number(order.quote.estimated_material_cost))}</p>
                <p>Estimated labor cost: {currency.format(Number(order.quote.estimated_labor_cost))}</p>
                <p>Total extra costs: {currency.format(Number(order.quote.total_extra_costs))}</p>
                <p>Total discounts: {currency.format(Number(order.quote.total_discounts))}</p>
                <form
                  className="account-form"
                  onSubmit={(event) => void handleStatusSubmit(event, order)}
                >
                  {nextStatuses.length > 0 ? (
                    <label>
                      Order status
                      <select defaultValue={order.status} name="status" required>
                        <option value={order.status}>Keep {orderStatusLabels[order.status]}</option>
                        {nextStatuses.map((status) => (
                          <option key={status} value={status}>{orderStatusLabels[status]}</option>
                        ))}
                      </select>
                    </label>
                  ) : <input name="status" type="hidden" value={order.status} />}
                  <label>
                    Actual installation date
                    <input defaultValue={order.actual_install_date ?? ''} name="actual_install_date" type="date" />
                  </label>
                  <label>
                    Project completion date
                    <input defaultValue={order.completion_date ?? ''} name="completion_date" type="date" />
                  </label>
                  <fieldset>
                    <legend>Actual material use (square feet)</legend>
                    {order.quote.line_items.filter(item => item.category === 'material').length === 0 ? (
                      <p>No material line items on this quote.</p>
                    ) : order.quote.line_items.filter(item => item.category === 'material').map(item => (
                      <div key={item.id}>
                        <p>
                          {item.description} — quoted {Number(item.quantity).toFixed(2)} {item.unit}
                        </p>
                        <label>
                          Actual installed floor area (estimated: {Number(item.base_sqft).toFixed(2)} sq ft)
                          <input
                            defaultValue={
                              materialUsageByLineItemId.get(item.id)?.actual_installed_sqft ?? Number(item.base_sqft)
                            }
                            min="0"
                            name={`installed_sqft_${item.id}`}
                            required
                            step="0.01"
                            type="number"
                          />
                        </label>
                        <label>
                          Actual material consumed (estimated coverage: {getQuotedMaterialCoverageSqft(item).toFixed(2)} sq ft)
                          <input
                            defaultValue={
                              materialUsageByLineItemId.get(item.id)?.actual_material_sqft
                              ?? getQuotedMaterialCoverageSqft(item)
                            }
                            min="0"
                            name={`material_sqft_${item.id}`}
                            required
                            step="0.01"
                            type="number"
                          />
                        </label>
                      </div>
                    ))}
                  </fieldset>
                  <label>
                    Completion notes (optional)
                    <textarea defaultValue={order.completion_notes ?? ''} maxLength={2000} name="completion_notes" rows={3} />
                  </label>
                  <button className="button button-secondary" disabled={updatingOrderId === order.id} type="submit">
                    {updatingOrderId === order.id ? 'Saving…' : 'Save installation details'}
                  </button>
                </form>
                {messageOrderId === order.id && <p aria-live="polite" className="form-message">{message}</p>}
              </li>
            )
          })}
        </ul>
      )}
    </WorkspacePage>
  )
}

export default AnnaOrdersPage
