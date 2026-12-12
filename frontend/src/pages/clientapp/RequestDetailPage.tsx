import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import RequestPhotoGallery from '../../components/RequestPhotoGallery'
import WorkspacePage from '../../components/WorkspacePage'
import { clientRequestDetailLoader } from '../../loaders/clientRequestDetailLoader'
import type { RequestStatus } from '../../loaders/requestDetailLoader'
import { getQuoteTotal } from '../../shared/quotePricing'

type ClientResponse = 'accepted' | 'countered' | 'declined'
type CounterProposal = {
  note: string | null
  suggested_price: number | null
}

const requestStatusLabels: Record<RequestStatus, string> = {
  pending: 'Pending review',
  rejected: 'Request rejected',
  awaiting_client: 'Your response is needed',
  awaiting_anna: 'Anna is reviewing your counter-proposal',
  accepted: 'Quote accepted',
  declined: 'Quote declined',
}

const currency = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
})

function RequestDetailPage() {
  const { request, rooms, photos, rejection, quote, quoteHistory, status } =
    useLoaderData<typeof clientRequestDetailLoader>()
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submitResponse(responseType: ClientResponse, proposal?: CounterProposal) {
    if (!quote) {
      return
    }

    setMessage('')
    const token = window.sessionStorage.getItem('authToken')
    if (!token) {
      setMessage('Your session has expired. Please log in again.')
      return
    }

    setIsSubmitting(true)
    try {
      const response = await fetch(
        `http://localhost:5050/api/client/requests/${request.id}/quotes/${quote.id}/respond`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            response: responseType,
            note: proposal?.note ?? null,
            suggested_price: proposal?.suggested_price ?? null,
          }),
        },
      )
      const result: { data?: { response: string }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to submit response (${response.status}).`)
      }

      setMessage(
        responseType === 'accepted'
          ? 'Quote accepted.'
          : responseType === 'declined'
            ? 'Quote declined.'
            : 'Counter-proposal sent to Anna.',
      )
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to submit your response.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleCounterSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const noteValue = formData.get('note')
    const note = typeof noteValue === 'string' ? noteValue.trim() : ''
    const suggestedPriceValue = formData.get('suggested_price')
    const suggestedPrice = typeof suggestedPriceValue === 'string' && suggestedPriceValue.trim() !== ''
      ? Number(suggestedPriceValue)
      : null

    if (
      suggestedPrice !== null
      && (
        !Number.isFinite(suggestedPrice)
        || suggestedPrice < 0
        || suggestedPrice > 99_999_999.99
        || Math.abs(suggestedPrice * 100 - Math.round(suggestedPrice * 100)) > 1e-6
      )
    ) {
      setMessage('Suggested price must be a valid amount between $0.00 and $99,999,999.99.')
      return
    }
    if (!note && suggestedPrice === null) {
      setMessage('Add a note or suggested price.')
      return
    }

    await submitResponse('countered', {
      note: note || null,
      suggested_price: suggestedPrice,
    })
  }

  return (
    <WorkspacePage
      eyebrow="Client account"
      title={`Request #${request.id}`}
      description="View your project details, quote versions, and responses."
    >
      <p><Link to="/app">Back to your requests</Link></p>
      <section aria-label="Request status">
        <h2>{requestStatusLabels[status]}</h2>
        {rejection && <p>Reason: {rejection.reason}</p>}
        {status === 'accepted' && (
          <p>
            Your order has been created. <Link to="/app/orders">View your orders</Link>.
          </p>
        )}
        {status === 'awaiting_anna' && (
          <p>Your counter-proposal has been sent. Anna will review it and may send a revised quote.</p>
        )}
      </section>

      {status === 'awaiting_client' && quote && (
        <section aria-label="Respond to current quote">
          <h2>Respond to quote version {quote.version_number}</h2>
          <p>
            Proposed installation date:{' '}
            {quote.installation_date
              ? new Date(`${quote.installation_date}T00:00:00`).toLocaleDateString()
              : 'Not specified'}
          </p>
          {quote.line_items.map((item) => (
            <p key={item.id}>
              {item.description} ({item.category}): {Number(item.quantity).toFixed(2)} {item.unit}
              {' '}x {currency.format(Number(item.unit_price))} = {currency.format(Number(item.line_total))}
            </p>
          ))}
          <p>Estimated material cost: {currency.format(Number(quote.estimated_material_cost))}</p>
          <p>Estimated labor cost: {currency.format(Number(quote.estimated_labor_cost))}</p>
          <p>Total extra costs: {currency.format(Number(quote.total_extra_costs))}</p>
          <p>Total discounts: {currency.format(Number(quote.total_discounts))}</p>
          <p>
            <strong>Final estimated total: {currency.format(getQuoteTotal(quote))}</strong>
          </p>
          <div className="actions">
            <button
              className="button button-primary"
              disabled={isSubmitting}
              onClick={() => void submitResponse('accepted')}
              type="button"
            >
              Accept quote
            </button>
            <button
              className="button button-secondary"
              disabled={isSubmitting}
              onClick={() => void submitResponse('declined')}
              type="button"
            >
              Decline quote
            </button>
          </div>
          <h3>Counter-propose</h3>
          <p>Enter a note, a suggested total, or both. Anna will build the revised quote.</p>
          <form className="account-form" onSubmit={handleCounterSubmit}>
            <label>
              Note
              <textarea maxLength={2000} name="note" rows={3} />
            </label>
            <label>
              Suggested total
              <input max="99999999.99" min="0" name="suggested_price" step="0.01" type="number" />
            </label>
            <button className="button button-secondary" disabled={isSubmitting} type="submit">
              {isSubmitting ? 'Sending counter-proposal…' : 'Send counter-proposal'}
            </button>
          </form>
          <p aria-live="polite" className="form-message">{message}</p>
        </section>
      )}

      {quoteHistory.length > 0 && (
        <section aria-label="Quote negotiation history">
          <h2>Quote history</h2>
          <ol className="quote-history">
            {quoteHistory.map((version) => (
              <li className="catalog-card" key={version.id}>
                <h3>Quote version {version.version_number}</h3>
                <p>Sent: {new Date(version.created_at.replace(' ', 'T')).toLocaleString()}</p>
                <p>
                  Proposed installation date:{' '}
                  {version.installation_date
                    ? new Date(`${version.installation_date}T00:00:00`).toLocaleDateString()
                    : 'Not specified'}
                </p>
                {version.line_items.map((item) => (
                  <p key={item.id}>
                    {item.description} ({item.category}): {Number(item.quantity).toFixed(2)} {item.unit}
                    {' '}x {currency.format(Number(item.unit_price))} = {currency.format(Number(item.line_total))}
                  </p>
                ))}
                <p>Estimated material cost: {currency.format(Number(version.estimated_material_cost))}</p>
                <p>Estimated labor cost: {currency.format(Number(version.estimated_labor_cost))}</p>
                <p>Total extra costs: {currency.format(Number(version.total_extra_costs))}</p>
                <p>Total discounts: {currency.format(Number(version.total_discounts))}</p>
                <p>
                  <strong>
                    Final estimated total: {currency.format(getQuoteTotal(version))}
                  </strong>
                </p>
                {version.client_response && (
                  <p>
                    Your response: {version.client_response.response}
                    {' '}({new Date(version.client_response.date.replace(' ', 'T')).toLocaleString()})
                  </p>
                )}
                {version.counter_proposal && (
                  <div>
                    <h4>Your counter-proposal</h4>
                    {version.counter_proposal.note && <p>{version.counter_proposal.note}</p>}
                    {version.counter_proposal.suggested_price !== null && (
                      <p>Suggested total: {currency.format(Number(version.counter_proposal.suggested_price))}</p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-label="Request summary">
        <h2>Project details</h2>
        <p>Budget: {currency.format(Number(request.budget))}</p>
        <p>Address: {request.address}</p>
        <p>
          Installation date:{' '}
          {request.installation_date
            ? new Date(`${request.installation_date}T00:00:00`).toLocaleDateString()
            : 'Not specified'}
        </p>
        {request.notes && <p>Notes: {request.notes}</p>}
      </section>
      <RequestPhotoGallery photos={photos} />
      <section aria-label="Requested rooms">
        <h2>Rooms</h2>
        {rooms.length === 0 ? (
          <p>No room details were provided for this request.</p>
        ) : (
          <ul className="catalog-grid">
            {rooms.map((room) => (
              <li className="catalog-card" key={room.id}>
                <h3>{room.room_type || 'Room'}</h3>
                <p>Area: {room.square_footage ?? 'Not specified'} sq. ft.</p>
                <p>Current flooring: {room.material_current || 'Not specified'}</p>
                <p>Preference: {room.preference_design || 'Not specified'}</p>
                <p>Removal required: {room.removal_required ? 'Yes' : 'No'}</p>
                {room.product && <p>Selected product: {room.product.product_name || 'Unnamed product'}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </WorkspacePage>
  )
}

export default RequestDetailPage
