import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { adminBillingLoader, type Bill, type BillResponse } from '../../loaders/billingLoader'

const currency = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
})

const billStatusLabels: Record<Bill['status'], string> = {
  issued: 'Issued',
  disputed: 'Under dispute',
  paid: 'Paid',
  superseded: 'Revised',
}

function formatDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString()
}

function formatDateTime(value: string): string {
  return new Date(value.replace(' ', 'T')).toLocaleString()
}

function responseLabel(response: BillResponse): string {
  const actor = response.actor === 'anna' ? 'Anna' : 'Client'
  return `${actor} — ${response.response_type}`
}

function AnnaBillingPage() {
  const {orders, bills} = useLoaderData<typeof adminBillingLoader>()
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const existingOrderIds = new Set(bills.map(bill => bill.order_id))
  const billableOrders = orders.filter(order => order.status === 'completed' && !existingOrderIds.has(order.id))

  async function createBill(orderId: number) {
    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      setMessage('Your admin session has expired. Please log in again.')
      return
    }

    setPendingAction(`order-${orderId}`)
    setMessage('')
    try {
      const response = await fetch(`http://localhost:5050/api/orders/${orderId}/bills`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      const result: { data?: { id: number }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to issue bill (${response.status}).`)
      }
      setMessage(`Bill #${result.data.id} issued for order #${orderId}.`)
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to issue bill.')
    } finally {
      setPendingAction(null)
    }
  }

  async function respondToBill(event: SubmitEvent<HTMLFormElement>, billId: number) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const responseType = formData.get('response_type')
    const note = formData.get('note')
    if (
      typeof responseType !== 'string'
      || !['explanation', 'charge', 'discount', 'credit'].includes(responseType)
      || typeof note !== 'string'
      || !note.trim()
    ) {
      setMessage('Choose a response type and enter a note.')
      return
    }

    const body: {
      response_type: string
      note: string
      description?: string
      amount?: number
      client_approved?: boolean
    } = {response_type: responseType, note: note.trim()}
    if (responseType !== 'explanation') {
      const description = formData.get('description')
      const amount = Number(formData.get('amount'))
      if (typeof description !== 'string' || !description.trim() || !Number.isFinite(amount) || amount <= 0) {
        setMessage('Enter an adjustment description and a positive amount.')
        return
      }
      body.description = description.trim()
      body.amount = amount
      body.client_approved = formData.get('client_approved') === 'on'
      if (responseType === 'charge' && !body.client_approved) {
        setMessage('Confirm that the client approved this additional charge.')
        return
      }
    }

    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      setMessage('Your admin session has expired. Please log in again.')
      return
    }

    setPendingAction(`bill-${billId}`)
    setMessage('')
    try {
      const response = await fetch(`http://localhost:5050/api/bills/${billId}/respond`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
      const result: { data?: { id: number; version_number?: number }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to update bill (${response.status}).`)
      }
      setMessage(result.data.version_number
        ? `Revised bill #${result.data.id} issued as version ${result.data.version_number}.`
        : `Response recorded for bill #${billId}.`)
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to update bill.')
    } finally {
      setPendingAction(null)
    }
  }

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title="Billing"
      description="Issue bills for completed orders, review disputes, and keep every bill version."
    >
      {message && <p aria-live="polite" className="form-message">{message}</p>}

      <h2>Completed orders awaiting a bill</h2>
      {billableOrders.length === 0 ? (
        <p>There are no completed orders awaiting a bill.</p>
      ) : (
        <ul className="catalog-grid">
          {billableOrders.map(order => (
            <li className="catalog-card" key={order.id}>
              <h3>Order #{order.id}</h3>
              <p>Client: {order.first_name} {order.last_name}</p>
              <p>Address: {order.address}</p>
              <p>Completion date: {order.completion_date ? formatDate(order.completion_date) : 'Not set'}</p>
              <p><Link to={`/admin/requests/${order.request_id}`}>View request and accepted quote</Link></p>
              <button
                className="button button-primary"
                disabled={pendingAction === `order-${order.id}`}
                onClick={() => void createBill(order.id)}
                type="button"
              >
                {pendingAction === `order-${order.id}` ? 'Issuing…' : 'Issue bill'}
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2>Bill history</h2>
      {bills.length === 0 ? (
        <p>No bills have been issued.</p>
      ) : (
        <ul className="catalog-grid">
          {bills.map(bill => (
            <li className="catalog-card" key={bill.id}>
              <h3>Bill #{bill.id} · Order #{bill.order_id} · Version {bill.version_number}</h3>
              <p>Client: {bill.first_name} {bill.last_name}</p>
              <p>Address: {bill.address}</p>
              <p>
                Status: <strong className={`request-status ${bill.is_overdue ? 'request-status-overdue' : `request-status-${bill.status}`}`}>
                  {bill.is_overdue ? `Overdue · ${billStatusLabels[bill.status]}` : billStatusLabels[bill.status]}
                </strong>
              </p>
              <p>Issued: {formatDateTime(bill.issued_at)}</p>
              <p>Due: {formatDate(bill.due_date)} (due when issued; overdue after 7 unpaid days)</p>
              <p>Total: {currency.format(Number(bill.total))}</p>
              <ul className="billing-detail-list">
                {bill.adjustments.map(item => (
                  <li key={item.id}>
                    {item.description}: {currency.format(Number(item.amount))}
                    {item.adjustment_type === 'charge' && !item.client_approved ? ' (approval missing)' : ''}
                  </li>
                ))}
              </ul>
              {bill.payments.map(payment => (
                <p key={payment.id}>
                  Demo payment {currency.format(Number(payment.amount))} on {formatDateTime(payment.paid_at)}
                  {payment.card_last_four ? ` · card ending ${payment.card_last_four}` : ''}
                </p>
              ))}
              {bill.responses.length > 0 && (
                <div className="billing-response-history">
                  <h4>Bill responses</h4>
                  {bill.responses.map(item => (
                    <p key={item.id}>
                      <strong>{responseLabel(item)}:</strong> {item.note}
                      <span className="billing-response-date"> {formatDateTime(item.created_at)}</span>
                    </p>
                  ))}
                </div>
              )}
              {(bill.status === 'issued' || bill.status === 'disputed') && (
                <form className="account-form billing-response-form" onSubmit={event => void respondToBill(event, bill.id)}>
                  <h4>Respond or revise this bill</h4>
                  <label>
                    Action
                    <select defaultValue="explanation" name="response_type">
                      <option value="explanation">Explain the bill</option>
                      <option value="charge">Add approved charge</option>
                      <option value="discount">Apply discount</option>
                      <option value="credit">Issue credit</option>
                    </select>
                  </label>
                  <label>
                    Response note
                    <textarea maxLength={2000} name="note" required rows={3} />
                  </label>
                  <label>
                    Adjustment description (for a charge, discount, or credit)
                    <input maxLength={255} name="description" />
                  </label>
                  <label>
                    Adjustment amount in dollars (enter a positive amount)
                    <input min="0.01" name="amount" step="0.01" type="number" />
                  </label>
                  <label className="billing-checkbox">
                    <input name="client_approved" type="checkbox" />
                    I confirm the client approved any additional charge
                  </label>
                  <p className="quote-suggestion">
                    Charges require client approval. Discounts and credits are deducted from the total.
                    Adjustments create a new bill version and retain this version in history.
                  </p>
                  <button
                    className="button button-secondary"
                    disabled={pendingAction === `bill-${bill.id}`}
                    type="submit"
                  >
                    {pendingAction === `bill-${bill.id}` ? 'Saving…' : 'Save response'}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </WorkspacePage>
  )
}

export default AnnaBillingPage
