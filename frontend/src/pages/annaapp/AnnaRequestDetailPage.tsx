import { useState, type SubmitEvent } from 'react'
import { Link, useLoaderData, useRevalidator } from 'react-router'
import RequestPhotoGallery from '../../components/RequestPhotoGallery'
import WorkspacePage from '../../components/WorkspacePage'
import { requestDetailLoader, type RequestDetailRoom } from '../../loaders/requestDetailLoader'
import {
  getLineItemTotal,
  getMaterialQuantity,
  getQuoteTotal,
  type QuoteLineItemCategory,
} from '../../shared/quotePricing'

const LABOR_RATE_PER_SQUARE_FOOT = 30
const REMOVAL_LABOR_RATE_PER_SQUARE_FOOT = 15
const MAX_QUOTE_COST = 99_999_999.99
const LINE_ITEM_CATEGORIES: Array<{ value: QuoteLineItemCategory; label: string }> = [
  {value: 'material', label: 'Material'},
  {value: 'labor', label: 'Labor'},
  {value: 'other', label: 'Other charge'},
  {value: 'discount', label: 'Discount'},
]

type DraftLineItem = {
  id: string
  room_id: number | null
  category: QuoteLineItemCategory
  description: string
  base_sqft: string
  waste_pct: string
  quantity: string
  unit: string
  unit_price: string
  line_total: string
}

function roundSuggestedCost(amount: number): number | null {
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_QUOTE_COST) {
    return null
  }
  const roundedAmount = Math.round((amount + Number.EPSILON) * 100) / 100
  return roundedAmount > MAX_QUOTE_COST ? null : roundedAmount
}

function toDraftLineItem(
  item: {
    id?: number
    room_id: number | null
    category: QuoteLineItemCategory
    description: string
    base_sqft: number | string | null
    waste_pct: number | string
    quantity: number | string
    unit: string
    unit_price: number | string
    line_total: number | string
  },
  index: number,
): DraftLineItem {
  return {
    id: String(item.id ?? `new-${index}`),
    room_id: item.room_id,
    category: item.category,
    description: item.description,
    base_sqft: item.base_sqft === null ? '' : String(item.base_sqft),
    waste_pct: String(item.waste_pct),
    quantity: String(item.quantity),
    unit: item.unit,
    unit_price: String(item.unit_price),
    line_total: String(item.line_total),
  }
}

function createInitialLineItems(rooms: RequestDetailRoom[], quote: { line_items: Array<Parameters<typeof toDraftLineItem>[0]> } | null): DraftLineItem[] {
  if (quote) {
    return quote.line_items.map((lineItem, index) => {
      const draft = toDraftLineItem(lineItem, index)
      const product = rooms.find(room => room.id === draft.room_id)?.product
      if (
        draft.category !== 'material'
        || draft.unit !== 'sq ft'
        || !product?.unit_type
        || product.unit_type === 'Square Foot'
        || product.square_footage_per_unit === null
        || product.square_footage_per_unit <= 0
        || !draft.base_sqft
      ) {
        return draft
      }

      const quantity = getMaterialQuantity(
        Number(draft.base_sqft),
        Number(draft.waste_pct),
        product.square_footage_per_unit,
        product.unit_type,
      )
      const unitPrice = Number(draft.unit_price)
      return {
        ...draft,
        quantity: String(quantity),
        unit: product.unit_type,
        line_total: getLineItemTotal({quantity, unit_price: unitPrice}).toFixed(2),
      }
    })
  }

  const items: DraftLineItem[] = []
  for (const room of rooms) {
    const area = room.square_footage
    if (area === null || !Number.isFinite(area) || area <= 0) {
      continue
    }

    const materialUnitPrice = room.product?.unit_price
    const coveragePerUnit = room.product?.square_footage_per_unit
    const unitType = room.product?.unit_type
    if (
      materialUnitPrice !== null
      && materialUnitPrice !== undefined
      && Number.isFinite(materialUnitPrice)
      && materialUnitPrice > 0
      && coveragePerUnit !== null
      && coveragePerUnit !== undefined
      && Number.isFinite(coveragePerUnit)
      && coveragePerUnit > 0
      && unitType
    ) {
      const quantity = getMaterialQuantity(area, 10, coveragePerUnit, unitType)
      const lineTotal = getLineItemTotal({quantity, unit_price: materialUnitPrice})
      if (quantity > 0 && quantity <= MAX_QUOTE_COST && lineTotal <= MAX_QUOTE_COST) {
        items.push({
          id: `material-${room.id}`,
          room_id: room.id,
          category: 'material',
          description: room.product?.product_name || 'Flooring material',
          base_sqft: area.toFixed(2),
          waste_pct: '10',
          quantity: quantity.toFixed(2),
          unit: unitType === 'Square Foot' ? 'sq ft' : unitType,
          unit_price: materialUnitPrice.toFixed(2),
          line_total: lineTotal.toFixed(2),
        })
      }
    }

    const laborTotal = roundSuggestedCost(area * LABOR_RATE_PER_SQUARE_FOOT) ?? 0
    if (laborTotal > 0) {
      items.push({
        id: `labor-${room.id}`,
        room_id: room.id,
        category: 'labor',
        description: 'Installation labor',
        base_sqft: area.toFixed(2),
        waste_pct: '0',
        quantity: area.toFixed(2),
        unit: 'sq ft',
        unit_price: LABOR_RATE_PER_SQUARE_FOOT.toFixed(2),
        line_total: laborTotal.toFixed(2),
      })
    }

    if (room.removal_required) {
      const removalLaborTotal = roundSuggestedCost(area * REMOVAL_LABOR_RATE_PER_SQUARE_FOOT) ?? 0
      if (removalLaborTotal > 0) {
        items.push({
          id: `removal-labor-${room.id}`,
          room_id: room.id,
          category: 'labor',
          description: 'Existing flooring removal labor',
          base_sqft: area.toFixed(2),
          waste_pct: '0',
          quantity: area.toFixed(2),
          unit: 'sq ft',
          unit_price: REMOVAL_LABOR_RATE_PER_SQUARE_FOOT.toFixed(2),
          line_total: removalLaborTotal.toFixed(2),
        })
      }
    }
  }
  return items
}

function AnnaRequestDetailPage() {
  const { request, rooms, photos, rejection, quote, quoteHistory, counterProposal, status } =
    useLoaderData<typeof requestDetailLoader>()
  const installationDateDefault = quote?.installation_date ?? request.installation_date ?? ''
  const revalidator = useRevalidator()
  const [message, setMessage] = useState('')
  const [isRejecting, setIsRejecting] = useState(false)
  const [isQuoting, setIsQuoting] = useState(false)
  const [lineItems, setLineItems] = useState<DraftLineItem[]>(() => createInitialLineItems(rooms, quote))
  const roomsMissingCatalogPricing = rooms.filter(room => room.product && (
    room.product.unit_price === null
    || room.product.unit_price <= 0
    || room.product.square_footage_per_unit === null
    || room.product.square_footage_per_unit <= 0
    || room.product.unit_type === null
  ))

  function getMaterialUnit(roomId: number | null): string {
    const unitType = rooms.find(room => room.id === roomId)?.product?.unit_type
    return unitType === 'Square Foot' ? 'sq ft' : unitType || 'sq ft'
  }

  function updateLineItem(id: string, field: keyof DraftLineItem, value: string | number | null) {
    setLineItems(items => items.map(item => {
      if (item.id !== id) {
        return item
      }

      const updated = {...item, [field]: value}
      if (field === 'category' && value === 'discount') {
        updated.unit = 'flat'
        updated.base_sqft = ''
        updated.waste_pct = '0'
        updated.quantity = '1'
      } else if (field === 'category' && value !== 'discount') {
        updated.unit = value === 'material'
          ? getMaterialUnit(updated.room_id)
          : value === 'labor'
            ? 'sq ft'
            : 'flat'
        if (value === 'labor') {
          updated.waste_pct = '0'
        }
      }
      if (field === 'room_id' && updated.category === 'material') {
        updated.unit = getMaterialUnit(updated.room_id)
      }

      const baseSqft = Number(updated.base_sqft)
      const wastePct = Number(updated.waste_pct)
      const roomProduct = rooms.find(room => room.id === updated.room_id)?.product
      const productUnit = roomProduct?.unit_type === 'Square Foot' ? 'sq ft' : roomProduct?.unit_type
      const usesCatalogPackage = updated.category === 'material'
        && roomProduct !== null
        && roomProduct !== undefined
        && productUnit === updated.unit
        && updated.unit !== 'sq ft'
      if (
        usesCatalogPackage
        && roomProduct?.square_footage_per_unit
        && Number.isFinite(baseSqft)
        && baseSqft > 0
        && Number.isFinite(wastePct)
      ) {
        updated.quantity = String(getMaterialQuantity(
          baseSqft,
          wastePct,
          roomProduct.square_footage_per_unit,
          roomProduct.unit_type || updated.unit,
        ))
      } else if (updated.unit === 'sq ft' && Number.isFinite(baseSqft) && baseSqft > 0 && Number.isFinite(wastePct)) {
        updated.quantity = (baseSqft * (updated.category === 'labor' ? 1 : 1 + wastePct / 100)).toFixed(2)
      } else if (updated.unit !== 'sq ft' && !usesCatalogPackage) {
        updated.base_sqft = ''
        updated.waste_pct = '0'
        updated.quantity = '1'
      }

      const quantity = Number(updated.quantity)
      const unitPrice = Number(updated.unit_price)
      updated.line_total = Number.isFinite(quantity) && Number.isFinite(unitPrice)
        ? getLineItemTotal({quantity, unit_price: unitPrice}).toFixed(2)
        : ''
      return updated
    }))
  }

  function addLineItem() {
    setLineItems(items => [...items, {
      id: `new-${Date.now()}-${items.length}`,
      room_id: null,
      category: 'other',
      description: '',
      base_sqft: '',
      waste_pct: '0',
      quantity: '1',
      unit: 'flat',
      unit_price: '',
      line_total: '',
    }])
  }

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

    const installationDate = formData.get('installation_date')
    if (typeof installationDate !== 'string' || !installationDate) {
      setMessage('Enter a proposed installation date.')
      return
    }
    if (lineItems.length === 0) {
      setMessage('Add at least one quote line item.')
      return
    }

    const submittedLineItems = lineItems.map((item) => {
      const baseSqft = item.base_sqft.trim() === '' ? null : Number(item.base_sqft)
      const wastePct = Number(item.waste_pct)
      const quantity = Number(item.quantity)
      const unitPrice = Number(item.unit_price)
      const lineTotal = Number(item.line_total)
      return {
        room_id: item.room_id,
        category: item.category,
        description: item.description.trim(),
        base_sqft: baseSqft,
        waste_pct: wastePct,
        quantity,
        unit: item.unit,
        unit_price: unitPrice,
        line_total: lineTotal,
      }
    })

    for (const item of submittedLineItems) {
      const roomProduct = item.room_id === null
        ? null
        : rooms.find(room => room.id === item.room_id)?.product
      if (item.category === 'material' && !roomProduct) {
        setMessage('Material line items must be assigned to a room with a catalog product.')
        return
      }
      const productUnit = roomProduct?.unit_type === 'Square Foot' ? 'sq ft' : roomProduct?.unit_type
      const isCatalogMaterial = item.category === 'material' && roomProduct !== null && roomProduct !== undefined
      const expectedQuantity = item.base_sqft === null
        ? null
        : isCatalogMaterial
          ? productUnit === item.unit && roomProduct.square_footage_per_unit !== null
            ? getMaterialQuantity(
              item.base_sqft,
              item.waste_pct,
              roomProduct.square_footage_per_unit,
              roomProduct.unit_type || item.unit,
            )
            : null
          : item.base_sqft * (item.category === 'labor' ? 1 : 1 + item.waste_pct / 100)
      if (
        !item.description
        || item.description.length > 200
        || (item.base_sqft !== null && (!Number.isFinite(item.base_sqft) || item.base_sqft <= 0))
        || !Number.isFinite(item.waste_pct)
        || item.waste_pct < 0
        || item.waste_pct > 100
        || !Number.isFinite(item.quantity)
        || item.quantity <= 0
        || !Number.isFinite(item.unit_price)
        || !Number.isFinite(item.line_total)
        || Math.abs(item.line_total - getLineItemTotal(item)) > 0.02
        || (isCatalogMaterial && expectedQuantity === null)
        || (expectedQuantity !== null && Math.abs(item.quantity - expectedQuantity) > 0.02)
        || (item.category === 'discount'
          ? item.unit_price >= 0 || item.line_total >= 0
          : item.unit_price <= 0 || item.line_total <= 0)
      ) {
        setMessage('Complete every line item with valid quantities, prices, and totals.')
        return
      }
    }

    const total = submittedLineItems.reduce((sum, item) => sum + item.line_total, 0)
    if (!Number.isFinite(total) || total < 0 || total > MAX_QUOTE_COST) {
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
          installation_date: installationDate,
          expected_version: quote?.version_number ?? 0,
          line_items: submittedLineItems,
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
                  Proposed installation date:{' '}
                  {version.installation_date
                    ? new Date(`${version.installation_date}T00:00:00`).toLocaleDateString()
                    : 'Not specified'}
                </p>
                {version.line_items.map((item) => (
                  <p key={item.id}>
                    {item.description} ({item.category}): {Number(item.quantity).toFixed(2)} {item.unit}
                    {' '}x ${Number(item.unit_price).toFixed(2)} = ${Number(item.line_total).toFixed(2)}
                  </p>
                ))}
                <p>Estimated material cost: ${Number(version.estimated_material_cost).toFixed(2)}</p>
                <p>Estimated labor cost: ${Number(version.estimated_labor_cost).toFixed(2)}</p>
                <p>Total extra costs: ${Number(version.total_extra_costs).toFixed(2)}</p>
                <p>Total discounts: ${Number(version.total_discounts).toFixed(2)}</p>
                <p>
                  <strong>
                    Final estimated total: ${getQuoteTotal(version).toFixed(2)}
                  </strong>
                </p>
                {version.client_response && (
                  <p>Client response: {version.client_response.response}</p>
                )}
                {version.counter_proposal && (
                  <div>
                    <h4>Client counter-proposal</h4>
                    {version.counter_proposal.note && <p>{version.counter_proposal.note}</p>}
                    {version.counter_proposal.suggested_price !== null && (
                      <p>Suggested total: ${Number(version.counter_proposal.suggested_price).toFixed(2)}</p>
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
            <p>
              Proposed installation date:{' '}
              {quote.installation_date
                ? new Date(`${quote.installation_date}T00:00:00`).toLocaleDateString()
                : 'Not specified'}
            </p>
            {quote.line_items.map((item) => (
              <p key={item.id}>
                {item.description} ({item.category}): {Number(item.quantity).toFixed(2)} {item.unit}
                {' '}x ${Number(item.unit_price).toFixed(2)} = ${Number(item.line_total).toFixed(2)}
              </p>
            ))}
            <p>Estimated material cost: ${Number(quote.estimated_material_cost).toFixed(2)}</p>
            <p>Estimated labor cost: ${Number(quote.estimated_labor_cost).toFixed(2)}</p>
            <p>Total extra costs: ${Number(quote.total_extra_costs).toFixed(2)}</p>
            <p>Total discounts: ${Number(quote.total_discounts).toFixed(2)}</p>
            <p>
              <strong>
                Final estimated total: ${getQuoteTotal(quote).toFixed(2)}
              </strong>
            </p>
          </>
        ) : (
          <>
            {counterProposal && (
              <div>
                <h2>Client counter-proposal</h2>
                {counterProposal.note && <p>{counterProposal.note}</p>}
                {counterProposal.suggested_price !== null && (
                  <p>Suggested total: ${Number(counterProposal.suggested_price).toFixed(2)}</p>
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
                Proposed installation date
                <input
                  defaultValue={installationDateDefault}
                  name="installation_date"
                  required
                  type="date"
                />
                <small className="quote-suggestion">
                  {quote?.installation_date
                    ? 'Carrying forward the previous quote date.'
                    : request.installation_date
                      ? 'Prefilled from the client’s requested date; editable.'
                      : 'No date was requested; select a proposed installation date.'}
                </small>
              </label>
              <h3>Quote line items</h3>
              <p>Add as many material, labor, other, or discount lines as needed.</p>
              {roomsMissingCatalogPricing.length > 0 && (
                <p className="billing-demo-note" role="status">
                  Some selected products are missing price, coverage, or pricing-unit data. No automatic material estimate
                  is available for those rooms; complete their catalog data before quoting.
                </p>
              )}
              <p>Material line items must be assigned to a room with a catalog product.</p>
              {lineItems.map((item) => {
                const roomProduct = rooms.find(room => room.id === item.room_id)?.product
                const productUnit = roomProduct?.unit_type === 'Square Foot' ? 'sq ft' : roomProduct?.unit_type
                const isCatalogMaterial = item.category === 'material' && roomProduct !== null && roomProduct !== undefined
                const isCatalogPackageLine = isCatalogMaterial
                  && productUnit === item.unit
                  && item.unit !== 'sq ft'
                return (
                <fieldset className="catalog-card" key={item.id}>
                  <legend>Line item</legend>
                  <label>
                    Category
                    <select
                      value={item.category}
                      onChange={(event) => updateLineItem(item.id, 'category', event.target.value)}
                    >
                      {LINE_ITEM_CATEGORIES.map(category => (
                        <option key={category.value} value={category.value}>{category.label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Room/area
                    <select
                      value={item.room_id ?? ''}
                      required={item.category === 'material'}
                      onChange={(event) => updateLineItem(
                        item.id,
                        'room_id',
                        event.target.value === '' ? null : Number(event.target.value),
                      )}
                    >
                      <option value="">Not assigned</option>
                      {rooms.map(room => (
                        <option key={room.id} value={room.id}>{room.room_type || `Room #${room.id}`}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Description
                    <input
                      maxLength={200}
                      required
                      value={item.description}
                      onChange={(event) => updateLineItem(item.id, 'description', event.target.value)}
                    />
                  </label>
                  {(item.unit === 'sq ft' || isCatalogPackageLine) && (
                    <>
                      <label>
                        Base square footage
                        <input
                          max="99999999.99"
                          min="0.01"
                          required
                          step="0.01"
                          type="number"
                          value={item.base_sqft}
                          onChange={(event) => updateLineItem(item.id, 'base_sqft', event.target.value)}
                        />
                      </label>
                      {item.category !== 'labor' && (
                        <label>
                          Waste percentage
                          <input
                            max="100"
                            min="0"
                            required
                            step="0.01"
                            type="number"
                            value={item.waste_pct}
                            onChange={(event) => updateLineItem(item.id, 'waste_pct', event.target.value)}
                          />
                        </label>
                      )}
                    </>
                  )}
                  <label>
                    Unit
                    <select
                      value={item.unit}
                      onChange={(event) => updateLineItem(item.id, 'unit', event.target.value)}
                    >
                      {isCatalogMaterial && productUnit ? (
                        <option value={productUnit}>{productUnit === 'sq ft' ? 'Square feet' : productUnit}</option>
                      ) : (
                        <>
                          {item.unit !== 'sq ft' && !['flat', 'each', 'hour'].includes(item.unit) && (
                            <option value={item.unit}>{item.unit}</option>
                          )}
                          <option value="sq ft">Square feet</option>
                          <option value="flat">Flat amount</option>
                          <option value="each">Each</option>
                          <option value="hour">Hour</option>
                        </>
                      )}
                    </select>
                  </label>
                  {isCatalogPackageLine && (
                    <p className="quote-suggestion">
                      Quantity is rounded up to whole {item.unit.toLowerCase()}s using the selected product&apos;s packaging coverage.
                    </p>
                  )}
                  <label>
                    Quantity
                    <input
                      max="99999999.99"
                      min="0.01"
                      required
                      step="0.01"
                      type="number"
                      value={item.quantity}
                      onChange={(event) => updateLineItem(item.id, 'quantity', event.target.value)}
                      readOnly={item.unit === 'sq ft' || isCatalogPackageLine}
                    />
                  </label>
                  <label>
                    Unit price
                    <input
                      max={item.category === 'discount' ? '0' : '99999999.99'}
                      min={item.category === 'discount' ? '-99999999.99' : '0.01'}
                      required
                      step="0.01"
                      type="number"
                      value={item.unit_price}
                      onChange={(event) => updateLineItem(item.id, 'unit_price', event.target.value)}
                    />
                  </label>
                  <p>Line total: ${item.line_total || '0.00'}</p>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => setLineItems(items => items.filter(candidate => candidate.id !== item.id))}
                  >
                    Remove line item
                  </button>
                </fieldset>
                )
              })}
              <button className="button button-secondary" type="button" onClick={addLineItem}>
                Add line item
              </button>
              <p>
                Estimated material cost:{' '}
                ${lineItems.filter(item => item.category === 'material').reduce((sum, item) => sum + Number(item.line_total || 0), 0).toFixed(2)}
              </p>
              <p>
                Estimated labor cost:{' '}
                ${lineItems.filter(item => item.category === 'labor').reduce((sum, item) => sum + Number(item.line_total || 0), 0).toFixed(2)}
              </p>
              <p>
                Total extra costs:{' '}
                ${lineItems.filter(item => item.category === 'other').reduce((sum, item) => sum + Number(item.line_total || 0), 0).toFixed(2)}
              </p>
              <p>
                Total discounts:{' '}
                ${lineItems.filter(item => item.category === 'discount').reduce((sum, item) => sum + Number(item.line_total || 0), 0).toFixed(2)}
              </p>
              <p>
                <strong>
                  Final estimated total:{' '}
                  ${lineItems.reduce((sum, item) => sum + Number(item.line_total || 0), 0).toFixed(2)}
                </strong>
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
