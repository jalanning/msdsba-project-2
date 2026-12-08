import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { adminOrdersLoader, type OrderStatus } from '../../loaders/ordersLoader'
import { getMaterialWasteCost, getQuoteTotal } from '../../shared/quotePricing'

const currency = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
})

const orderStatusLabels: Record<OrderStatus, string> = {
  scheduled: 'Scheduled',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const nextOrderStatuses: Record<OrderStatus, OrderStatus[]> = {
  scheduled: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
}

function isOrderStatus(value: string): value is OrderStatus {
  return value === 'scheduled'
    || value === 'completed'
    || value === 'cancelled'
}

function formatDate(value: string | null): string {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString() : 'Not set'
}

function AnnaOrdersPage() {
  const orders = useLoaderData<typeof adminOrdersLoader>()
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [messageOrderId, setMessageOrderId] = useState<number | null>(null)
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null)

  async function handleStatusSubmit(event: SubmitEvent<HTMLFormElement>, orderId: number, currentStatus: OrderStatus) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const status = formData.get('status')
    if (
      typeof status !== 'string'
      || !isOrderStatus(status)
      || !nextOrderStatuses[currentStatus].includes(status)
    ) {
      setMessageOrderId(orderId)
      setMessage('Choose a valid next status for this order.')
      return
    }

    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      setMessageOrderId(orderId)
      setMessage('Your admin session has expired. Please log in again.')
      return
    }

    setMessageOrderId(orderId)
    setMessage('')
    setUpdatingOrderId(orderId)
    try {
      const response = await fetch(`http://localhost:5050/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({status}),
      })
      const result: { data?: { status: OrderStatus }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to update order (${response.status}).`)
      }

      setMessage(`Order #${orderId} updated to ${orderStatusLabels[result.data.status]}.`)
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
                <p>Installation date: {formatDate(order.install_date)}</p>
                <p>Completion date: {formatDate(order.completion_date)}</p>
                <p>
                  Accepted quote v{order.quote.version_number} total:{' '}
                  {currency.format(getQuoteTotal(order.quote))}
                </p>
                <p>Materials before waste: {currency.format(Number(order.quote.material_cost))}</p>
                <p>Material waste: {currency.format(getMaterialWasteCost(order.quote))}</p>
                <p>Removal: {currency.format(Number(order.quote.removal_cost))}</p>
                <p>Labor: {currency.format(Number(order.quote.labor_cost))}</p>
                {Number(order.quote.misc_cost) !== 0 && (
                  <p>Miscellaneous/add-on amount: {currency.format(Number(order.quote.misc_cost))}</p>
                )}
                {order.quote.line_items.map((item) => (
                  <p key={item.id}>
                    {item.note || 'Unlabeled item'}: {currency.format(Number(item.price))}
                  </p>
                ))}
                {nextStatuses.length > 0 && (
                  <form
                    className="account-form"
                    onSubmit={(event) => void handleStatusSubmit(event, order.id, order.status)}
                  >
                    <label>
                      Update status
                      <select defaultValue="" name="status" required>
                        <option disabled value="">Choose next status</option>
                        {nextStatuses.map((status) => (
                          <option key={status} value={status}>{orderStatusLabels[status]}</option>
                        ))}
                      </select>
                    </label>
                    <button className="button button-secondary" disabled={updatingOrderId === order.id} type="submit">
                      {updatingOrderId === order.id ? 'Updating…' : 'Update order'}
                    </button>
                  </form>
                )}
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
