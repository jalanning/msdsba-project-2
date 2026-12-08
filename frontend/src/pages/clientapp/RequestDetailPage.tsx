import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import RequestPhotoGallery from '../../components/RequestPhotoGallery'
import WorkspacePage from '../../components/WorkspacePage'
import { clientRequestDetailLoader } from '../../loaders/clientRequestDetailLoader'
import type { RequestStatus } from '../../loaders/requestDetailLoader'
import { getMaterialWasteCost, getQuoteAdditionalChargesTotal, getQuoteTotal } from '../../shared/quotePricing'

type ClientResponse = 'accepted' | 'countered' | 'declined'
type CounterProposal = {
  note: string | null
  material_cost: number | null
  material_quantity_sqft: number | null
  removal_quantity_sqft: number | null
  installation_date: string | null
  labor_cost: number | null
  misc_cost: number | null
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
            material_cost: proposal?.material_cost ?? null,
            material_quantity_sqft: proposal?.material_quantity_sqft ?? null,
            removal_quantity_sqft: proposal?.removal_quantity_sqft ?? null,
            installation_date: proposal?.installation_date ?? null,
            labor_cost: proposal?.labor_cost ?? null,
            misc_cost: proposal?.misc_cost ?? null,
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
    const costValues = ['material_cost', 'labor_cost', 'misc_cost'].map((name) => {
      const value = formData.get(name)
      return typeof value === 'string' && value.trim() !== '' ? Number(value) : null
    })
    const quantityValues = ['material_quantity_sqft', 'removal_quantity_sqft'].map((name) => {
      const value = formData.get(name)
      return typeof value === 'string' && value.trim() !== '' ? Number(value) : null
    })
    const installationDateValue = formData.get('installation_date')
    const installationDate = typeof installationDateValue === 'string' && installationDateValue
      ? installationDateValue
      : null

    const [materialCost, laborCost, additionalCharges] = costValues
    if (
      [materialCost, laborCost].some((value) => value !== null && (!Number.isFinite(value) || value < 0))
      || (additionalCharges !== null && (
        !Number.isFinite(additionalCharges)
        || Math.abs(additionalCharges) > 99_999_999.99
        || Math.abs(additionalCharges * 100 - Math.round(additionalCharges * 100)) > 1e-6
      ))
    ) {
      setMessage('Material and labor costs must be non-negative. The proposed add-on total must be a valid amount.')
      return
    }
    if (quantityValues.some((value) => value !== null && (!Number.isFinite(value) || value < 0))) {
      setMessage('Proposed quantities must be non-negative amounts.')
      return
    }
    if (!note && costValues.every((value) => value === null) && quantityValues.every((value) => value === null) && !installationDate) {
      setMessage('Add a note, proposed cost or quantity, or installation date.')
      return
    }

    await submitResponse('countered', {
      note: note || null,
      material_cost: costValues[0],
      material_quantity_sqft: quantityValues[0],
      removal_quantity_sqft: quantityValues[1],
      installation_date: installationDate,
      labor_cost: costValues[1],
      misc_cost: costValues[2],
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
            Estimated material quantity:{' '}
            {quote.material_quantity_sqft === null
              ? 'Not recorded'
              : `${Number(quote.material_quantity_sqft).toFixed(2)} sq. ft. (includes 10% waste)`}
          </p>
          <p>Materials before waste: {currency.format(Number(quote.material_cost))}</p>
          <p>
            Material waste ({Number(quote.material_waste_percentage).toFixed(2)}%):
            {' '}{currency.format(getMaterialWasteCost(quote))}
          </p>
          <p>
            Existing flooring removal: {Number(quote.removal_quantity_sqft).toFixed(2)} sq. ft.
            {' '}at $15.00/sq. ft. = {currency.format(Number(quote.removal_cost))}
          </p>
          <p>
            Proposed installation date:{' '}
            {quote.installation_date
              ? new Date(`${quote.installation_date}T00:00:00`).toLocaleDateString()
              : 'Not specified'}
          </p>
          <p>Labor: {currency.format(Number(quote.labor_cost))}</p>
          {Number(quote.misc_cost) !== 0 && (
            <p>Miscellaneous/add-on amount: {currency.format(Number(quote.misc_cost))}</p>
          )}
          {quote.line_items.map((item) => (
            <p key={item.id}>{item.note || 'Unlabeled item'}: {currency.format(Number(item.price))}</p>
          ))}
          <p>
            <strong>Total: {currency.format(getQuoteTotal(quote))}</strong>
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
          <p>Enter a note, revised amounts, or both. Material amounts are before the 10% waste charge.</p>
          <form className="account-form" onSubmit={handleCounterSubmit}>
            <label>
              Note
              <textarea maxLength={2000} name="note" rows={3} />
            </label>
            <label>
              Proposed material quantity (sq. ft.)
              <input max="99999999.99" min="0" name="material_quantity_sqft" step="0.01" type="number" />
            </label>
            <label>
              Proposed flooring removal quantity (sq. ft.)
              <input max="99999999.99" min="0" name="removal_quantity_sqft" step="0.01" type="number" />
            </label>
            <label>
              Proposed installation date
              <input name="installation_date" type="date" />
            </label>
            <label>
              Materials before waste
              <input max="99999999.99" min="0" name="material_cost" step="0.01" type="number" />
            </label>
            <label>
              Labor
              <input max="99999999.99" min="0" name="labor_cost" step="0.01" type="number" />
            </label>
            <label>
              Proposed combined add-on total
              <input
                defaultValue={getQuoteAdditionalChargesTotal(quote).toFixed(2)}
                max="99999999.99"
                min="-99999999.99"
                name="misc_cost"
                step="0.01"
                type="number"
              />
              <small>
                Replaces the current combined underlayment, trim/baseboards, stairs, delivery, other, and discount amounts.
                A negative amount represents a net discount.
              </small>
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
                  Estimated material quantity:{' '}
                  {version.material_quantity_sqft === null
                    ? 'Not recorded'
                    : `${Number(version.material_quantity_sqft).toFixed(2)} sq. ft.`}
                </p>
                <p>Materials before waste: {currency.format(Number(version.material_cost))}</p>
                <p>
                  Material waste ({Number(version.material_waste_percentage).toFixed(2)}%):
                  {' '}{currency.format(getMaterialWasteCost(version))}
                </p>
                <p>
                  Existing flooring removal: {Number(version.removal_quantity_sqft).toFixed(2)} sq. ft.
                  {' '}at $15.00/sq. ft. = {currency.format(Number(version.removal_cost))}
                </p>
                <p>
                  Proposed installation date:{' '}
                  {version.installation_date
                    ? new Date(`${version.installation_date}T00:00:00`).toLocaleDateString()
                    : 'Not specified'}
                </p>
                <p>Labor: {currency.format(Number(version.labor_cost))}</p>
                {Number(version.misc_cost) !== 0 && (
                  <p>Miscellaneous/add-on amount: {currency.format(Number(version.misc_cost))}</p>
                )}
                {version.line_items.map((item) => (
                  <p key={item.id}>{item.note || 'Unlabeled item'}: {currency.format(Number(item.price))}</p>
                ))}
                <p>
                  <strong>
                    Total: {currency.format(getQuoteTotal(version))}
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
                    {version.counter_proposal.material_quantity_sqft !== null && (
                      <p>Material quantity proposed: {Number(version.counter_proposal.material_quantity_sqft).toFixed(2)} sq. ft.</p>
                    )}
                    {version.counter_proposal.removal_quantity_sqft !== null && (
                      <p>Removal quantity proposed: {Number(version.counter_proposal.removal_quantity_sqft).toFixed(2)} sq. ft.</p>
                    )}
                    {version.counter_proposal.installation_date && (
                      <p>
                        Installation date proposed:{' '}
                        {new Date(`${version.counter_proposal.installation_date}T00:00:00`).toLocaleDateString()}
                      </p>
                    )}
                    {version.counter_proposal.material_cost !== null && (
                      <p>Materials proposed before waste: {currency.format(Number(version.counter_proposal.material_cost))}</p>
                    )}
                    {version.counter_proposal.labor_cost !== null && (
                      <p>Labor proposed: {currency.format(Number(version.counter_proposal.labor_cost))}</p>
                    )}
                    {version.counter_proposal.misc_cost !== null && (
                      <p>Proposed add-on amount: {currency.format(Number(version.counter_proposal.misc_cost))}</p>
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
