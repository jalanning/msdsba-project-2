import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { adminBillLoader, type Bill, type BillResponse } from '../../loaders/billingLoader'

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

function AnnaBillDetailPage() {
  const bill = useLoaderData<typeof adminBillLoader>()
  const revalidator = useRevalidator()
  const [responseType, setResponseType] = useState('explanation')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function respond(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const note = formData.get('note')
    if (typeof note !== 'string' || !note.trim()) {
      setMessage('Enter a response note.')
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
      body.client_approved = responseType === 'charge' && formData.get('client_approved') === 'on'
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

    setIsSubmitting(true)
    setMessage('')
    try {
      const response = await fetch(`http://localhost:5050/api/bills/${bill.id}/respond`, {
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
        : `Response recorded for bill #${bill.id}.`)
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to update bill.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title={`Bill #${bill.id}`}
      description={`Order #${bill.order_id} · Version ${bill.version_number}`}
    >
      <p><Link to="/admin/billing">Back to billing</Link></p>
      <p>Client: {bill.first_name} {bill.last_name}</p>
      <p>Address: {bill.address}</p>
      <p>Status: {bill.is_overdue ? `Overdue · ${billStatusLabels[bill.status]}` : billStatusLabels[bill.status]}</p>
      <p>Issued: {formatDateTime(bill.issued_at)}</p>
      <p>Due: {formatDate(bill.due_date)}</p>
      <p className="billing-total">Total: {currency.format(Number(bill.total))}</p>
      <ul className="billing-detail-list">
        {bill.adjustments.map(item => (
          <li key={item.id}>
            {item.description}: {currency.format(Number(item.amount))}
          </li>
        ))}
      </ul>
      {bill.payments.map(payment => (
        <p key={payment.id}>
          Payment {currency.format(Number(payment.amount))} on {formatDateTime(payment.paid_at)}
          {payment.card_last_four ? ` · card ending ${payment.card_last_four}` : ''}
        </p>
      ))}
      {bill.responses.length > 0 && (
        <section>
          <h2>Bill responses</h2>
          {bill.responses.map(item => (
            <p key={item.id}>
              <strong>{responseLabel(item)}:</strong> {item.note}
              <span className="billing-response-date"> {formatDateTime(item.created_at)}</span>
            </p>
          ))}
        </section>
      )}

      {(bill.status === 'issued' || bill.status === 'disputed') && (
        <form className="account-form billing-response-form" onSubmit={respond}>
          <h2>Respond or revise this bill</h2>
          <label>
            Action
            <select value={responseType} onChange={event => setResponseType(event.target.value)}>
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
          {responseType !== 'explanation' && (
            <>
              <label>
                Adjustment description
                <input maxLength={255} name="description" required />
              </label>
              <label>
                Adjustment amount
                <input min="0.01" name="amount" required step="0.01" type="number" />
              </label>
            </>
          )}
          {responseType === 'charge' && (
            <label className="billing-checkbox">
              <input name="client_approved" type="checkbox" />
              I confirm the client approved this additional charge
            </label>
          )}
          <p className="quote-suggestion">
            Additional charges require client approval. Adjustments create a new bill version.
          </p>
          <button className="button button-secondary" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Saving…' : 'Save response'}
          </button>
          <p aria-live="polite" className="form-message">{message}</p>
        </form>
      )}
    </WorkspacePage>
  )
}

export default AnnaBillDetailPage
