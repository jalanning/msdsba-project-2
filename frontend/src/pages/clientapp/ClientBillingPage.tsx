import { useState, type SubmitEvent } from 'react'
import { useLoaderData, useRevalidator } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { clientBillingLoader, type Bill, type BillResponse } from '../../loaders/billingLoader'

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

function ClientBillingPage() {
  const bills = useLoaderData<typeof clientBillingLoader>()
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [pendingBillId, setPendingBillId] = useState<number | null>(null)

  async function submitPayment(bill: Bill) {
    const token = window.sessionStorage.getItem('authToken')
    if (!token) {
      setMessage('Your session has expired. Please log in again.')
      return
    }

    setPendingBillId(bill.id)
    setMessage('')
    try {
      const response = await fetch(`http://localhost:5050/api/client/bills/${bill.id}/pay`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      const result: { data?: { payment_reference: string }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to record payment (${response.status}).`)
      }
      setMessage(`Demo payment recorded for bill #${bill.id}. Reference: ${result.data.payment_reference}.`)
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to record payment.')
    } finally {
      setPendingBillId(null)
    }
  }

  async function submitDispute(event: SubmitEvent<HTMLFormElement>, billId: number) {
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

    setPendingBillId(billId)
    setMessage('')
    try {
      const response = await fetch(`http://localhost:5050/api/client/bills/${billId}/disputes`, {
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
      setMessage(`Dispute submitted for bill #${billId}.`)
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to submit dispute.')
    } finally {
      setPendingBillId(null)
    }
  }

  return (
    <WorkspacePage
      eyebrow="Client account"
      title="Bills and payments"
      description="Review final bills, pay using your saved demo card, or dispute a bill with a note."
    >
      {message && <p aria-live="polite" className="form-message">{message}</p>}
      <p className="billing-demo-note">
        Payments here are simulated for the project; no card is charged by a payment provider.
      </p>
      {bills.length === 0 ? (
        <p>You do not have a bill yet. Anna can issue one after your order is completed.</p>
      ) : (
        <ul className="catalog-grid">
          {bills.map(bill => (
            <li className="catalog-card" key={bill.id}>
              <h2>Bill #{bill.id} · Order #{bill.order_id} · Version {bill.version_number}</h2>
              <p>
                Status: <strong className={`request-status ${bill.is_overdue ? 'request-status-overdue' : `request-status-${bill.status}`}`}>
                  {bill.is_overdue ? `Overdue · ${billStatusLabels[bill.status]}` : billStatusLabels[bill.status]}
                </strong>
              </p>
              <p>Service address: {bill.address}</p>
              <p>Issued: {formatDateTime(bill.issued_at)}</p>
              <p>Due: {formatDate(bill.due_date)} (due when issued; overdue after 7 unpaid days)</p>
              <p className="billing-total">Amount: {currency.format(Number(bill.total))}</p>
              <ul className="billing-detail-list">
                {bill.adjustments.map(item => (
                  <li key={item.id}>
                    {item.description}: {currency.format(Number(item.amount))}
                  </li>
                ))}
              </ul>
              {bill.payments.map(payment => (
                <p key={payment.id}>
                  Demo payment: {currency.format(Number(payment.amount))} on {formatDateTime(payment.paid_at)}
                  {payment.card_last_four ? ` · saved card ending ${payment.card_last_four}` : ''}
                </p>
              ))}
              {bill.responses.length > 0 && (
                <div className="billing-response-history">
                  <h3>Bill discussion</h3>
                  {bill.responses.map(item => (
                    <p key={item.id}>
                      <strong>{responseLabel(item)}:</strong> {item.note}
                      <span className="billing-response-date"> {formatDateTime(item.created_at)}</span>
                    </p>
                  ))}
                </div>
              )}
              {bill.status === 'disputed' && <p>Anna has not yet responded to this dispute.</p>}
              {bill.status === 'issued' && (
                <>
                  {bill.has_saved_card || Number(bill.total) === 0 ? (
                    <button
                      className="button button-primary"
                      disabled={pendingBillId === bill.id}
                      onClick={() => void submitPayment(bill)}
                      type="button"
                    >
                      {pendingBillId === bill.id
                        ? 'Recording…'
                        : Number(bill.total) === 0
                          ? 'Settle zero balance'
                          : 'Pay using saved card'}
                    </button>
                  ) : (
                    <p>No saved card is available for this account.</p>
                  )}
                  <form className="account-form billing-dispute-form" onSubmit={event => void submitDispute(event, bill.id)}>
                    <label>
                      Dispute this bill
                      <textarea maxLength={2000} name="note" placeholder="Explain what you believe is incorrect." required rows={3} />
                    </label>
                    <button
                      className="button button-secondary"
                      disabled={pendingBillId === bill.id}
                      type="submit"
                    >
                      Submit dispute
                    </button>
                  </form>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </WorkspacePage>
  )
}

export default ClientBillingPage
