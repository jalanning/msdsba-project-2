import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { clientBillLoader, type Bill, type BillResponse } from '../../loaders/billingLoader'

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
  return `${response.actor === 'anna' ? 'Anna' : 'You'} — ${response.response_type}`
}

function ClientBillDetailPage() {
  const bill = useLoaderData<typeof clientBillLoader>()
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submitPayment() {
    const token = window.sessionStorage.getItem('authToken')
    if (!token) {
      setMessage('Your session has expired. Please log in again.')
      return
    }

    setIsSubmitting(true)
    setMessage('')
    try {
      const response = await fetch(`http://localhost:5050/api/client/bills/${bill.id}/pay`, {
        method: 'POST',
        headers: {Authorization: `Bearer ${token}`},
      })
      const result: { data?: { payment_reference: string }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to record payment (${response.status}).`)
      }
      setMessage(`Demo payment recorded. Reference: ${result.data.payment_reference}.`)
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to record payment.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function submitDispute(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const noteValue = new FormData(event.currentTarget).get('note')
    const note = typeof noteValue === 'string' ? noteValue.trim() : ''
    if (!note) {
      setMessage('Enter a note explaining why you dispute the bill.')
      return
    }

    const token = window.sessionStorage.getItem('authToken')
    if (!token) {
      setMessage('Your session has expired. Please log in again.')
      return
    }

    setIsSubmitting(true)
    setMessage('')
    try {
      const response = await fetch(`http://localhost:5050/api/client/bills/${bill.id}/disputes`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({note}),
      })
      const result: { data?: { status: string }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to submit dispute (${response.status}).`)
      }
      setMessage('Dispute submitted.')
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to submit dispute.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <WorkspacePage
      eyebrow="Client account"
      title={`Bill #${bill.id}`}
      description={`Order #${bill.order_id} · Version ${bill.version_number}`}
    >
      <p><Link to="/app/billing">Back to bills</Link></p>
      <p>Status: {bill.is_overdue ? `Overdue · ${billStatusLabels[bill.status]}` : billStatusLabels[bill.status]}</p>
      <p>Service address: {bill.address}</p>
      <p>Issued: {formatDateTime(bill.issued_at)}</p>
      <p>Due: {formatDate(bill.due_date)}</p>
      <p className="billing-total">Amount: {currency.format(Number(bill.total))}</p>
      <ul className="billing-detail-list">
        {bill.adjustments.map(item => (
          <li key={item.id}>{item.description}: {currency.format(Number(item.amount))}</li>
        ))}
      </ul>
      {bill.payments.map(payment => (
        <p key={payment.id}>
          Demo payment: {currency.format(Number(payment.amount))} on {formatDateTime(payment.paid_at)}
          {payment.card_last_four ? ` · saved card ending ${payment.card_last_four}` : ''}
        </p>
      ))}
      {bill.responses.length > 0 && (
        <section>
          <h2>Bill discussion</h2>
          {bill.responses.map(item => (
            <p key={item.id}>
              <strong>{responseLabel(item)}:</strong> {item.note}
              <span className="billing-response-date"> {formatDateTime(item.created_at)}</span>
            </p>
          ))}
        </section>
      )}

      {(bill.status === 'issued' || bill.status === 'disputed') && (
        <>
          {bill.has_saved_card || Number(bill.total) === 0 ? (
            <button
              className="button button-primary"
              disabled={isSubmitting}
              onClick={() => void submitPayment()}
              type="button"
            >
              {isSubmitting
                ? 'Recording…'
                : Number(bill.total) === 0
                  ? 'Settle zero balance'
                  : 'Pay using saved card'}
            </button>
          ) : (
            <p>No saved card is available for this account.</p>
          )}
          {bill.status === 'issued' && (
          <form className="account-form billing-dispute-form" onSubmit={submitDispute}>
            <label>
              Dispute this bill
              <textarea maxLength={2000} name="note" placeholder="Explain what you believe is incorrect." required rows={3} />
            </label>
            <button className="button button-secondary" disabled={isSubmitting} type="submit">
              Submit dispute
            </button>
          </form>
          )}
        </>
      )}
      <p aria-live="polite" className="form-message">{message}</p>
    </WorkspacePage>
  )
}

export default ClientBillDetailPage
