import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useParams, useRevalidator } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { adminBillingLoader } from '../../loaders/billingLoader'

function AnnaBillIssuePage() {
  const {orders, bills} = useLoaderData<typeof adminBillingLoader>()
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [adjustmentType, setAdjustmentType] = useState('none')
  const {orderId: orderIdParam} = useParams()
  const orderId = Number(orderIdParam)
  const order = orders.find(candidate => candidate.id === orderId)
  const existingBill = bills.find(bill => bill.order_id === orderId)

  async function issueBill(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    let adjustment = null
    if (adjustmentType !== 'none') {
      const description = formData.get('description')
      const amount = Number(formData.get('amount'))
      if (typeof description !== 'string' || !description.trim() || !Number.isFinite(amount) || amount <= 0) {
        setMessage('Enter an adjustment description and positive amount.')
        return
      }
      adjustment = {
        adjustment_type: adjustmentType,
        description: description.trim(),
        amount,
        client_approved: adjustmentType === 'charge' && formData.get('client_approved') === 'on'
      }
      if (adjustmentType === 'charge' && !adjustment.client_approved) {
        setMessage('Confirm that the client approved this additional charge.')
        return
      }
    }

    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      setMessage('Your admin session has expired. Please log in again.')
      return
    }

    setIsSubmitting(true)
    setMessage('')
    try {
      const response = await fetch(`http://localhost:5050/api/orders/${orderId}/bills`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({adjustment}),
      })
      const result: { data?: { id: number }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to issue bill (${response.status}).`)
      }
      setMessage(`Bill #${result.data.id} issued.`)
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to issue bill.')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!order || order.status !== 'completed') {
    return (
      <WorkspacePage
        eyebrow="Anna's workspace"
        title="Bill unavailable"
        description="Only completed orders can receive a bill."
      >
        <p>This order is not available for bill issuance.</p>
        <p><Link to="/admin/billing">Back to billing</Link></p>
      </WorkspacePage>
    )
  }

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title={`Issue bill for order #${order.id}`}
      description="Review the completed order before issuing the first bill."
    >
      <p><Link to="/admin/billing">Back to billing</Link></p>
      <p>Client: {order.first_name} {order.last_name}</p>
      <p>Address: {order.address}</p>
      <p>Completion date: {order.completion_date || 'Not set'}</p>
      <p><Link to={`/admin/requests/${order.request_id}`}>Review accepted quote and order details</Link></p>
      {existingBill ? (
        <p>A bill already exists for this order. <Link to={`/admin/billing/${existingBill.id}`}>Open bill #{existingBill.id}</Link>.</p>
      ) : (
        <form className="account-form" onSubmit={issueBill}>
          <h2>Optional pre-issue adjustment</h2>
          <label>
            Adjustment
            <select value={adjustmentType} onChange={event => setAdjustmentType(event.target.value)}>
              <option value="none">No adjustment</option>
              <option value="charge">Approved additional charge</option>
              <option value="discount">Discount</option>
              <option value="credit">Credit</option>
            </select>
          </label>
          {adjustmentType !== 'none' && (
            <>
              <label>
                Description
                <input maxLength={255} name="description" required />
              </label>
              <label>
                Amount
                <input min="0.01" name="amount" required step="0.01" type="number" />
              </label>
            </>
          )}
          {adjustmentType === 'charge' && (
            <label className="billing-checkbox">
              <input name="client_approved" type="checkbox" />
              I confirm the client approved this additional charge
            </label>
          )}
          <button className="button button-primary" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Issuing…' : 'Issue bill'}
          </button>
        </form>
      )}
      <p aria-live="polite" className="form-message">{message}</p>
    </WorkspacePage>
  )
}

export default AnnaBillIssuePage
