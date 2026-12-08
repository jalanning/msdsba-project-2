import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import RequestPhotoGallery from '../../components/RequestPhotoGallery'
import WorkspacePage from '../../components/WorkspacePage'
import { requestDetailLoader, type RequestDetailRoom } from '../../loaders/requestDetailLoader'
import { getMaterialWasteCost, getQuoteAdditionalChargesTotal, getQuoteTotal } from '../../shared/quotePricing'

const MATERIAL_WASTE_PERCENTAGE = 10
const LABOR_RATE_PER_SQUARE_FOOT = 30
const REMOVAL_RATE_PER_SQUARE_FOOT = 15
const MAX_QUOTE_COST = 99_999_999.99

function roundSuggestedCost(amount: number): number | null {
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_QUOTE_COST) {
    return null
  }
  const roundedAmount = Math.round((amount + Number.EPSILON) * 100) / 100
  return roundedAmount > MAX_QUOTE_COST ? null : roundedAmount
}

function formatCostInput(value: number | string | null | undefined): string {
  if (value === null || value === undefined) {
    return ''
  }
  const amount = Number(value)
  return Number.isFinite(amount) ? amount.toFixed(2) : ''
}

function getMaterialSuggestion(rooms: RequestDetailRoom[]): number | null {
  if (rooms.length === 0) {
    return null
  }

  let total = 0
  for (const room of rooms) {
    const area = room.square_footage
    const price = room.product?.unit_price
    const coverage = room.product?.square_footage_per_unit
    if (
      area === null
      || area === undefined
      || !Number.isFinite(area)
      || area <= 0
      || price === null
      || price === undefined
      || !Number.isFinite(price)
      || price < 0
      || coverage === null
      || coverage === undefined
      || !Number.isFinite(coverage)
      || coverage <= 0
    ) {
      return null
    }

    const packageCount = Math.ceil(area / coverage)
    total += packageCount * price
  }

  return roundSuggestedCost(total)
}

function getAreaSuggestion(rooms: RequestDetailRoom[], includeWaste: boolean): number | null {
  if (rooms.length === 0) {
    return includeWaste ? null : 0
  }

  let totalArea = 0
  for (const room of rooms) {
    const requiresRemoval = room.removal_required === true || Number(room.removal_required) === 1
    if (!includeWaste && !requiresRemoval) {
      continue
    }

    const area = room.square_footage
    if (area === null || area === undefined || !Number.isFinite(area) || area <= 0) {
      return null
    }
    totalArea += area
  }

  return roundSuggestedCost(totalArea * (includeWaste ? 1 + MATERIAL_WASTE_PERCENTAGE / 100 : 1))
}

function getLaborSuggestion(rooms: RequestDetailRoom[]): number | null {
  if (rooms.length === 0) {
    return null
  }

  let totalArea = 0
  for (const room of rooms) {
    const area = room.square_footage
    if (area === null || area === undefined || !Number.isFinite(area) || area <= 0) {
      return null
    }
    totalArea += area
  }

  return roundSuggestedCost(totalArea * LABOR_RATE_PER_SQUARE_FOOT)
}

function AnnaRequestDetailPage() {
  const { request, rooms, photos, rejection, quote, quoteHistory, counterProposal, status } =
    useLoaderData<typeof requestDetailLoader>()
  const suggestedMaterialCost = getMaterialSuggestion(rooms)
  const suggestedMaterialQuantity = getAreaSuggestion(rooms, true)
  const suggestedRemovalQuantity = getAreaSuggestion(rooms, false)
  const suggestedLaborCost = getLaborSuggestion(rooms)
  const materialCostDefault = counterProposal?.material_cost ?? quote?.material_cost ?? suggestedMaterialCost
  const materialQuantityDefault = counterProposal?.material_quantity_sqft
    ?? quote?.material_quantity_sqft
    ?? suggestedMaterialQuantity
  const removalQuantityDefault = counterProposal?.removal_quantity_sqft
    ?? quote?.removal_quantity_sqft
    ?? suggestedRemovalQuantity
  const installationDateDefault = counterProposal?.installation_date
    ?? quote?.installation_date
    ?? request.installation_date
    ?? ''
  const laborCostDefault = counterProposal?.labor_cost ?? quote?.labor_cost ?? suggestedLaborCost
  const additionalChargesDefault = counterProposal?.misc_cost
    ?? (quote ? getQuoteAdditionalChargesTotal(quote) : 0)
  const materialPrefillMessage = counterProposal?.material_cost !== null
    && counterProposal?.material_cost !== undefined
    ? `Client proposed: $${Number(counterProposal.material_cost).toFixed(2)} before waste; editable.`
    : quote
      ? `No new material amount was proposed; carrying forward $${Number(quote.material_cost).toFixed(2)}.`
      : suggestedMaterialCost === null
        ? 'Suggestion unavailable: every room needs an area and catalog price/coverage.'
        : `Suggested: $${suggestedMaterialCost.toFixed(2)} for whole packages before the 10% waste charge. Editable.`
  const laborPrefillMessage = counterProposal?.labor_cost !== null
    && counterProposal?.labor_cost !== undefined
    ? `Client proposed: $${Number(counterProposal.labor_cost).toFixed(2)}; editable.`
    : quote
      ? `No new labor amount was proposed; carrying forward $${Number(quote.labor_cost).toFixed(2)}.`
      : suggestedLaborCost === null
        ? 'Suggestion unavailable: every room needs a valid area.'
        : `Suggested: $${suggestedLaborCost.toFixed(2)} ($30.00 per sq. ft. across all rooms). Editable; adjust for extra labor as needed.`
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [isRejecting, setIsRejecting] = useState(false)
  const [isQuoting, setIsQuoting] = useState(false)

  async function handleRejectSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const form = event.currentTarget
    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      setMessage('Your admin session has expired. Please log in again.')
      return
    }

    const reason = new FormData(form).get('reason')
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 200) {
      setMessage('Enter a rejection reason of 1 to 200 characters.')
      return
    }

    setIsRejecting(true)
    try {
      const response = await fetch(`http://localhost:5050/api/requests/${request.id}/reject`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({reason: reason.trim()}),
      })
      const result: { data?: { response: string }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to reject request (${response.status}).`)
      }

      setMessage('Request rejected.')
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to reject request.')
    } finally {
      setIsRejecting(false)
    }
  }

  async function handleQuoteSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const formData = new FormData(event.currentTarget)
    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      setMessage('Your admin session has expired. Please log in again.')
      return
    }

    const values = ['material_cost', 'labor_cost'].map((name) => {
      const value = formData.get(name)
      return typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN
    })
    const additionalChargesValue = formData.get('misc_cost')
    const additionalCharges = typeof additionalChargesValue === 'string' && additionalChargesValue.trim() !== ''
      ? Number(additionalChargesValue)
      : Number.NaN
    const quantityValues = ['material_quantity_sqft', 'removal_quantity_sqft'].map((name) => {
      const value = formData.get(name)
      return typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN
    })
    const installationDate = formData.get('installation_date')
    if (values.some((value) => !Number.isFinite(value) || value < 0)) {
      setMessage('Material and labor costs must be non-negative.')
      return
    }
    if (
      !Number.isFinite(additionalCharges)
      || Math.abs(additionalCharges) > MAX_QUOTE_COST
      || Math.abs(additionalCharges * 100 - Math.round(additionalCharges * 100)) > 1e-6
    ) {
      setMessage('Enter a valid additional amount or discount with no more than two decimal places.')
      return
    }
    if (
      !Number.isFinite(quantityValues[0])
      || quantityValues[0] <= 0
      || !Number.isFinite(quantityValues[1])
      || quantityValues[1] < 0
      || typeof installationDate !== 'string'
      || !installationDate
    ) {
      setMessage('Enter valid material and removal quantities and a proposed installation date.')
      return
    }
    const total = values[0] * (1 + MATERIAL_WASTE_PERCENTAGE / 100)
      + quantityValues[1] * REMOVAL_RATE_PER_SQUARE_FOOT
      + values[1]
      + additionalCharges
    if (total < 0 || total > MAX_QUOTE_COST) {
      setMessage('The quote total must be between $0.00 and $99,999,999.99.')
      return
    }

    setIsQuoting(true)
    try {
      const response = await fetch(`http://localhost:5050/api/requests/${request.id}/quote`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          material_cost: values[0],
          material_quantity_sqft: quantityValues[0],
          removal_quantity_sqft: quantityValues[1],
          labor_cost: values[1],
          misc_cost: additionalCharges,
          installation_date: installationDate,
          expected_version: quote?.version_number ?? 0,
        }),
      })
      const result: { data?: { id: number; version_number: number }; error?: string } = await response.json()
      if (!response.ok || !result.data) {
        throw new Error(result.error || `Unable to submit quote (${response.status}).`)
      }

      setMessage('Quote sent to the client.')
      await revalidator.revalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to submit quote.')
    } finally {
      setIsQuoting(false)
    }
  }

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title={`Request #${request.id}`}
      description="Review the client's project details before preparing a quote."
    >
      <p><Link to="/admin/requests">Back to client requests</Link></p>
      <section aria-label="Request summary">
        <h2>{request.first_name} {request.last_name}</h2>
        <p>Budget: ${request.budget.toLocaleString()}</p>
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
                {room.product ? (
                  <div>
                    <h4>Selected product</h4>
                    <p>{room.product.product_name || 'Unnamed product'}</p>
                    {room.product.type_name && <p>Type: {room.product.type_name}</p>}
                    {room.product.manufacturer_name && <p>Manufacturer: {room.product.manufacturer_name}</p>}
                    {room.product.color && <p>Color: {room.product.color}</p>}
                    {room.product.unit_price !== null && (
                      <p>
                        Price: ${room.product.unit_price.toFixed(2)}
                        {room.product.unit_type && ` / ${room.product.unit_type}`}
                      </p>
                    )}
                    {room.product.square_footage_per_unit !== null && (
                      <p>{room.product.square_footage_per_unit} sq. ft. per unit</p>
                    )}
                    {room.product.description && <p>{room.product.description}</p>}
                  </div>
                ) : (
                  <p>No catalog product selected.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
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
                    : `${Number(version.material_quantity_sqft).toFixed(2)} sq. ft. (includes ${MATERIAL_WASTE_PERCENTAGE}% waste)`}
                </p>
                <p>Materials before waste: ${Number(version.material_cost).toFixed(2)}</p>
                <p>
                  Material waste ({Number(version.material_waste_percentage).toFixed(2)}%):
                  {' '}${getMaterialWasteCost(version).toFixed(2)}
                </p>
                <p>
                  Existing flooring removal: {Number(version.removal_quantity_sqft).toFixed(2)} sq. ft.
                  {' '}at ${REMOVAL_RATE_PER_SQUARE_FOOT.toFixed(2)}/sq. ft.: ${Number(version.removal_cost).toFixed(2)}
                </p>
                <p>
                  Proposed installation date:{' '}
                  {version.installation_date
                    ? new Date(`${version.installation_date}T00:00:00`).toLocaleDateString()
                    : 'Not specified'}
                </p>
                <p>Labor: ${Number(version.labor_cost).toFixed(2)}</p>
                {Number(version.misc_cost) !== 0 && (
                  <p>
                    Miscellaneous/add-on amount:{' '}
                    {Number(version.misc_cost) < 0 ? '-$' : '$'}
                    {Math.abs(Number(version.misc_cost)).toFixed(2)}
                  </p>
                )}
                {version.line_items.map((item) => (
                  <p key={item.id}>
                    {item.note || 'Unlabeled item'}: {Number(item.price) < 0 ? '-$' : '$'}
                    {Math.abs(Number(item.price)).toFixed(2)}
                  </p>
                ))}
                <p>
                  <strong>
                    Total: ${getQuoteTotal(version).toFixed(2)}
                  </strong>
                </p>
                {version.client_response && (
                  <p>Client response: {version.client_response.response}</p>
                )}
                {version.counter_proposal && (
                  <div>
                    <h4>Client counter-proposal</h4>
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
                      <p>Materials proposed before waste: ${Number(version.counter_proposal.material_cost).toFixed(2)}</p>
                    )}
                    {version.counter_proposal.labor_cost !== null && (
                      <p>Labor proposed: ${Number(version.counter_proposal.labor_cost).toFixed(2)}</p>
                    )}
                    {version.counter_proposal.misc_cost !== null && (
                      <p>
                        Proposed add-on amount:{' '}
                        {Number(version.counter_proposal.misc_cost) < 0 ? '-$' : '$'}
                        {Math.abs(Number(version.counter_proposal.misc_cost)).toFixed(2)}
                      </p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      <section aria-label="Request decision">
        {rejection ? (
          <>
            <h2>Request rejected</h2>
            <p>Reason: {rejection.reason}</p>
            <p>Rejected: {new Date(rejection.rejected_at.replace(' ', 'T')).toLocaleString()}</p>
          </>
        ) : status === 'accepted' ? (
          <h2>Client accepted the quote</h2>
        ) : status === 'declined' ? (
          <h2>Client declined the quote</h2>
        ) : status === 'awaiting_client' && quote ? (
          <>
            <h2>Waiting for client response to quote version {quote.version_number}</h2>
            <p>Materials before waste: ${Number(quote.material_cost).toFixed(2)}</p>
            <p>
              Material waste ({Number(quote.material_waste_percentage).toFixed(2)}%):
              {' '}${getMaterialWasteCost(quote).toFixed(2)}
            </p>
            <p>
              Existing flooring removal: {Number(quote.removal_quantity_sqft).toFixed(2)} sq. ft.
              {' '}at ${REMOVAL_RATE_PER_SQUARE_FOOT.toFixed(2)}/sq. ft. = ${Number(quote.removal_cost).toFixed(2)}
            </p>
            <p>
              Estimated material quantity:{' '}
              {quote.material_quantity_sqft === null
                ? 'Not recorded'
                : `${Number(quote.material_quantity_sqft).toFixed(2)} sq. ft.`}
            </p>
            <p>
              Proposed installation date:{' '}
              {quote.installation_date
                ? new Date(`${quote.installation_date}T00:00:00`).toLocaleDateString()
                : 'Not specified'}
            </p>
            <p>Labor: ${Number(quote.labor_cost).toFixed(2)}</p>
            {Number(quote.misc_cost) !== 0 && (
              <p>
                Miscellaneous/add-on amount:{' '}
                {Number(quote.misc_cost) < 0 ? '-$' : '$'}
                {Math.abs(Number(quote.misc_cost)).toFixed(2)}
              </p>
            )}
            {quote.line_items.map((item) => (
              <p key={item.id}>
                {item.note || 'Unlabeled item'}: {Number(item.price) < 0 ? '-$' : '$'}
                {Math.abs(Number(item.price)).toFixed(2)}
              </p>
            ))}
            <p>
              <strong>
                Total: ${getQuoteTotal(quote).toFixed(2)}
              </strong>
            </p>
          </>
        ) : (
          <>
            {counterProposal && (
              <div>
                <h2>Client counter-proposal</h2>
                {counterProposal.note && <p>{counterProposal.note}</p>}
                {counterProposal.material_quantity_sqft !== null && (
                  <p>Material quantity proposed: {Number(counterProposal.material_quantity_sqft).toFixed(2)} sq. ft.</p>
                )}
                {counterProposal.removal_quantity_sqft !== null && (
                  <p>Removal quantity proposed: {Number(counterProposal.removal_quantity_sqft).toFixed(2)} sq. ft.</p>
                )}
                {counterProposal.installation_date && (
                  <p>
                    Installation date proposed:{' '}
                    {new Date(`${counterProposal.installation_date}T00:00:00`).toLocaleDateString()}
                  </p>
                )}
                {counterProposal.material_cost !== null && (
                  <p>Materials proposed before waste: ${Number(counterProposal.material_cost).toFixed(2)}</p>
                )}
                {counterProposal.labor_cost !== null && (
                  <p>Labor proposed: ${Number(counterProposal.labor_cost).toFixed(2)}</p>
                )}
                {counterProposal.misc_cost !== null && (
                  <p>
                    Proposed combined add-on total:{' '}
                    {Number(counterProposal.misc_cost) < 0 ? '-$' : '$'}
                    {Math.abs(Number(counterProposal.misc_cost)).toFixed(2)}
                  </p>
                )}
              </div>
            )}
            <h2>{quote ? 'Prepare revised quote' : 'Accept request and prepare quote'}</h2>
            <p>
              {quote
                ? `This will create quote version ${quote.version_number + 1}; earlier versions remain in the history.`
                : 'Sending the initial quote accepts this request into the quote negotiation.'}
            </p>
            <form className="account-form" onSubmit={handleQuoteSubmit}>
              <label>
                Estimated material quantity (sq. ft., including {MATERIAL_WASTE_PERCENTAGE}% waste)
                <input
                  defaultValue={formatCostInput(materialQuantityDefault)}
                  max="99999999.99"
                  min="0.01"
                  name="material_quantity_sqft"
                  required
                  step="0.01"
                  type="number"
                />
                <small className="quote-suggestion">
                  {suggestedMaterialQuantity === null
                    ? 'Suggestion unavailable: every room needs a valid area.'
                    : quote && counterProposal?.material_quantity_sqft == null && quote.material_quantity_sqft !== null
                      ? `No new quantity was proposed; carrying forward ${Number(quote.material_quantity_sqft).toFixed(2)} sq. ft.`
                      : quote && counterProposal?.material_quantity_sqft == null
                        ? `Previous quantity was not recorded; using the suggested ${suggestedMaterialQuantity.toFixed(2)} sq. ft.`
                      : counterProposal?.material_quantity_sqft != null
                        ? `Client proposed ${Number(counterProposal.material_quantity_sqft).toFixed(2)} sq. ft.; editable.`
                        : `Suggested: ${suggestedMaterialQuantity.toFixed(2)} sq. ft. for all rooms plus waste. Editable.`}
                </small>
              </label>
              <label>
                Flooring removal quantity (sq. ft.)
                <input
                  defaultValue={formatCostInput(removalQuantityDefault)}
                  max="99999999.99"
                  min="0"
                  name="removal_quantity_sqft"
                  required
                  step="0.01"
                  type="number"
                />
                <small className="quote-suggestion">
                  {quote && counterProposal?.removal_quantity_sqft == null
                    ? `No new removal quantity was proposed; carrying forward ${Number(quote.removal_quantity_sqft).toFixed(2)} sq. ft.`
                    : counterProposal?.removal_quantity_sqft != null
                      ? `Client proposed ${Number(counterProposal.removal_quantity_sqft).toFixed(2)} sq. ft.; editable.`
                      : `Suggested: ${Number(suggestedRemovalQuantity ?? 0).toFixed(2)} sq. ft. from rooms marked for removal. Editable.`}
                  {' '}Suggested charge: ${((removalQuantityDefault ?? 0) * REMOVAL_RATE_PER_SQUARE_FOOT).toFixed(2)}
                  {' '}at ${REMOVAL_RATE_PER_SQUARE_FOOT.toFixed(2)} per sq. ft.; final charge follows the entered quantity.
                </small>
              </label>
              <label>
                Proposed installation date
                <input
                  defaultValue={installationDateDefault}
                  name="installation_date"
                  required
                  type="date"
                />
                <small className="quote-suggestion">
                  {counterProposal?.installation_date
                    ? 'Prefilled with the client’s proposed date; editable.'
                    : quote?.installation_date
                      ? 'No new date was proposed; carrying forward the previous quote date.'
                      : request.installation_date
                        ? 'Prefilled from the client’s requested date; editable.'
                        : 'No date was requested; select a proposed installation date.'}
                </small>
              </label>
              <label>
                Materials
                <input
                  defaultValue={formatCostInput(materialCostDefault)}
                  max="99999999.99"
                  min="0"
                  name="material_cost"
                  required
                  step="0.01"
                  type="number"
                />
                <small className="quote-suggestion">
                  {materialPrefillMessage}
                </small>
              </label>
              <label>
                Labor
                <input
                  defaultValue={formatCostInput(laborCostDefault)}
                  max="99999999.99"
                  min="0"
                  name="labor_cost"
                  required
                  step="0.01"
                  type="number"
                />
                <small className="quote-suggestion">
                  {laborPrefillMessage}
                </small>
              </label>
              <label>
                Miscellaneous/add-on total (use a negative amount for a discount)
                <input
                  defaultValue={formatCostInput(additionalChargesDefault)}
                  max="99999999.99"
                  min="-99999999.99"
                  name="misc_cost"
                  required
                  step="0.01"
                  type="number"
                />
                <small className="quote-suggestion">
                  One amount replaces the previous add-on total. The quote history keeps older itemized details.
                </small>
              </label>
              <p className="quote-suggestion">
                A fixed {MATERIAL_WASTE_PERCENTAGE}% material-waste charge will be added to the material amount and shown separately to the client.
              </p>
              <p className="quote-suggestion">
                Removal charge is calculated at ${REMOVAL_RATE_PER_SQUARE_FOOT.toFixed(2)} per quoted sq. ft. of removal.
              </p>
              <button className="button button-primary" disabled={isQuoting || isRejecting} type="submit">
                {isQuoting ? 'Submitting quote…' : quote ? 'Send revised quote' : 'Accept request and send quote'}
              </button>
              <p aria-live="polite" className="form-message">{message}</p>
            </form>
            {!quote && (
              <>
                <h2>Reject request</h2>
                <p>Rejecting closes this request instead of starting a quote negotiation.</p>
                <form className="account-form" onSubmit={handleRejectSubmit}>
                  <label>
                    Reason
                    <textarea maxLength={200} name="reason" required rows={3} />
                  </label>
                  <button className="button button-secondary" disabled={isRejecting || isQuoting} type="submit">
                    {isRejecting ? 'Rejecting request…' : 'Reject request'}
                  </button>
                  <p aria-live="polite" className="form-message">{message}</p>
                </form>
              </>
            )}
          </>
        )}
      </section>
    </WorkspacePage>
  )
}

export default AnnaRequestDetailPage
