import { useState, type SubmitEvent } from 'react'
import { useLoaderData, useRevalidator } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { adminCatalogLoader } from '../../loaders/catalogLoader'
import type { FlooringProduct } from '../../shared/FlooringProduct'

function isSquareFootUnit(unitType: string | null | undefined): boolean {
  return unitType?.trim().toLowerCase() === 'square foot'
}

function getOptionalDimension(value: FormDataEntryValue | null): number | null {
  return typeof value === 'string' && value.trim() ? Number(value) : null
}

function hasValidDimensions(width: number | null, length: number | null): boolean {
  if (width === null && length === null) {
    return true
  }
  return width !== null
    && Number.isFinite(width)
    && width > 0
    && length !== null
    && Number.isFinite(length)
    && length > 0
}

function AnnaCatalogPage() {
  const { products, options } = useLoaderData<typeof adminCatalogLoader>()
  const revalidator = useRevalidator()
  const [savingProductId, setSavingProductId] = useState<number | null>(null)
  const [isAddingProduct, setIsAddingProduct] = useState(false)
  const [newPricingUnitId, setNewPricingUnitId] = useState('')
  const [savingManufacturerId, setSavingManufacturerId] = useState<number | null>(null)
  const [isAddingManufacturer, setIsAddingManufacturer] = useState(false)
  const [productMessage, setProductMessage] = useState('')
  const [messageProductId, setMessageProductId] = useState<number | null>(null)
  const [manufacturerMessage, setManufacturerMessage] = useState('')
  const [messageManufacturerId, setMessageManufacturerId] = useState<number | null>(null)
  const [formMessage, setFormMessage] = useState('')
  const [manufacturerFormMessage, setManufacturerFormMessage] = useState('')
  const selectedPricingUnit = options.pricingUnits.find(option => String(option.id) === newPricingUnitId)
  const isNewProductPricedBySquareFoot = isSquareFootUnit(selectedPricingUnit?.label)

  async function sendCatalogRequest(
    path: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: object,
  ) {
    const token = window.sessionStorage.getItem('annaAuthToken')
    if (!token) {
      throw new Error('Your admin session has expired. Please log in again.')
    }

    const response = await fetch(`http://localhost:5050${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const result: { data?: unknown; error?: string } = await response.json()
    if (!response.ok || !result.data) {
      throw new Error(result.error || `Unable to save catalog (${response.status}).`)
    }
  }

  async function handleAddManufacturer(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const name = formData.get('manufacturer_name')
    if (typeof name !== 'string' || !name.trim()) {
      setManufacturerFormMessage('Enter a manufacturer name.')
      return
    }

    setIsAddingManufacturer(true)
    setManufacturerFormMessage('')
    try {
      await sendCatalogRequest('/api/admin/manufacturers', 'POST', { name: name.trim() })
      form.reset()
      setManufacturerFormMessage('Manufacturer added.')
      await revalidator.revalidate()
    } catch (error) {
      setManufacturerFormMessage(error instanceof Error ? error.message : 'Unable to add manufacturer.')
    } finally {
      setIsAddingManufacturer(false)
    }
  }

  async function handleEditManufacturer(event: SubmitEvent<HTMLFormElement>, manufacturerId: number) {
    event.preventDefault()
    setMessageManufacturerId(manufacturerId)
    setManufacturerMessage('')
    const formData = new FormData(event.currentTarget)
    const name = formData.get('manufacturer_name')
    if (typeof name !== 'string' || !name.trim()) {
      setManufacturerMessage('Enter a manufacturer name.')
      return
    }

    setSavingManufacturerId(manufacturerId)
    try {
      await sendCatalogRequest(`/api/admin/manufacturers/${manufacturerId}`, 'PATCH', {
        name: name.trim(),
      })
      setManufacturerMessage('Manufacturer updated.')
      await revalidator.revalidate()
    } catch (error) {
      setManufacturerMessage(error instanceof Error ? error.message : 'Unable to update manufacturer.')
    } finally {
      setSavingManufacturerId(null)
    }
  }

  async function handleDeleteManufacturer(manufacturerId: number, name: string) {
    if (!window.confirm(`Delete manufacturer "${name}"?`)) {
      return
    }

    setMessageManufacturerId(manufacturerId)
    setManufacturerMessage('')
    setSavingManufacturerId(manufacturerId)
    try {
      await sendCatalogRequest(`/api/admin/manufacturers/${manufacturerId}`, 'DELETE')
      setManufacturerMessage('Manufacturer deleted.')
      await revalidator.revalidate()
    } catch (error) {
      setManufacturerMessage(error instanceof Error ? error.message : 'Unable to delete manufacturer.')
    } finally {
      setSavingManufacturerId(null)
    }
  }

  async function handleEdit(event: SubmitEvent<HTMLFormElement>, product: FlooringProduct) {
    event.preventDefault()
    setMessageProductId(product.id)
    setProductMessage('')
    const formData = new FormData(event.currentTarget)
    const productName = formData.get('product_name')
    const description = formData.get('description')
    const color = formData.get('color')
    const productWidth = getOptionalDimension(formData.get('product_width_dimension_inches'))
    const productLength = getOptionalDimension(formData.get('product_length_dimension_inches'))
    const unitPrice = Number(formData.get('unit_price'))
    const squareFootageValue = formData.get('square_footage_per_unit')
    const squareFootagePerUnit = isSquareFootUnit(product.unit_type)
      ? 1
      : typeof squareFootageValue === 'string' && squareFootageValue.trim()
        ? Number(squareFootageValue)
        : null

    if (
      typeof productName !== 'string'
      || !productName.trim()
      || typeof description !== 'string'
      || typeof color !== 'string'
      || !Number.isFinite(unitPrice)
      || unitPrice <= 0
      || !hasValidDimensions(productWidth, productLength)
      || squareFootagePerUnit === null
      || !Number.isFinite(squareFootagePerUnit)
      || squareFootagePerUnit <= 0
    ) {
      setProductMessage('Enter a product name, a positive unit price and coverage, and both dimensions or neither.')
      return
    }

    setSavingProductId(product.id)
    setProductMessage('')
    try {
      await sendCatalogRequest(`/api/admin/catalog/${product.id}`, 'PATCH', {
        product_name: productName.trim(),
        description: description.trim(),
        color: color.trim() || null,
        product_width_dimension_inches: productWidth,
        product_length_dimension_inches: productLength,
        unit_price: unitPrice,
        square_footage_per_unit: squareFootagePerUnit,
      })
      setProductMessage(`Product #${product.id} updated.`)
      await revalidator.revalidate()
    } catch (error) {
      setProductMessage(error instanceof Error ? error.message : 'Unable to update product.')
    } finally {
      setSavingProductId(null)
    }
  }

  async function handleActiveChange(productId: number, isActive: boolean) {
    setMessageProductId(productId)
    setSavingProductId(productId)
    setProductMessage('')
    try {
      await sendCatalogRequest(`/api/admin/catalog/${productId}/active`, 'PATCH', {
        is_active: isActive,
      })
      setProductMessage(`Product #${productId} ${isActive ? 'enabled' : 'disabled'}.`)
      await revalidator.revalidate()
    } catch (error) {
      setProductMessage(error instanceof Error ? error.message : 'Unable to update product status.')
    } finally {
      setSavingProductId(null)
    }
  }

  async function handleAdd(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(event.currentTarget)
    const productName = formData.get('product_name')
    const description = formData.get('description')
    const color = formData.get('color')
    const productWidth = getOptionalDimension(formData.get('product_width_dimension_inches'))
    const productLength = getOptionalDimension(formData.get('product_length_dimension_inches'))
    const unitPrice = Number(formData.get('unit_price'))
    const floorTypeId = Number(formData.get('floor_type_id'))
    const manufacturerId = Number(formData.get('manufacturer_id'))
    const pricingUnitId = Number(formData.get('pricing_unit_id'))
    const chosenPricingUnit = options.pricingUnits.find(option => option.id === pricingUnitId)
    const squareFootagePerUnit = isSquareFootUnit(chosenPricingUnit?.label)
      ? 1
      : Number(formData.get('square_footage_per_unit'))

    if (
      typeof productName !== 'string'
      || !productName.trim()
      || typeof description !== 'string'
      || typeof color !== 'string'
      || !Number.isFinite(unitPrice)
      || unitPrice <= 0
      || !hasValidDimensions(productWidth, productLength)
      || !Number.isFinite(squareFootagePerUnit)
      || squareFootagePerUnit <= 0
      || !Number.isSafeInteger(floorTypeId)
      || floorTypeId < 1
      || !Number.isSafeInteger(manufacturerId)
      || manufacturerId < 1
      || !Number.isSafeInteger(pricingUnitId)
      || pricingUnitId < 1
    ) {
      setFormMessage('Complete required fields with positive price and coverage; enter both dimensions or neither.')
      return
    }

    setIsAddingProduct(true)
    setFormMessage('')
    try {
      await sendCatalogRequest('/api/admin/catalog', 'POST', {
        product_name: productName.trim(),
        description: description.trim(),
        color: color.trim() || null,
        product_width_dimension_inches: productWidth,
        product_length_dimension_inches: productLength,
        unit_price: unitPrice,
        square_footage_per_unit: squareFootagePerUnit,
        floor_type_id: floorTypeId,
        manufacturer_id: manufacturerId,
        pricing_unit_id: pricingUnitId,
      })
      form.reset()
      setNewPricingUnitId('')
      setFormMessage('Catalog item added.')
      await revalidator.revalidate()
    } catch (error) {
      setFormMessage(error instanceof Error ? error.message : 'Unable to add catalog item.')
    } finally {
      setIsAddingProduct(false)
    }
  }

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title="Catalog"
      description="Edit product details and prices, add new flooring, or disable products without removing their history."
    >
      <section className="request-section" aria-labelledby="catalog-add-heading">
        <div className="request-section-heading">
          <span className="request-step" aria-hidden="true">+</span>
          <div>
            <h2 id="catalog-add-heading">Add a catalog item</h2>
            <p>Choose the flooring type, manufacturer, and unit used to price the item.</p>
          </div>
        </div>
        <form className="account-form" onSubmit={(event) => void handleAdd(event)}>
          <div className="request-fields">
            <label className="request-field">
              Product name
              <input maxLength={50} name="product_name" required />
            </label>
            <label className="request-field">
              Pricing unit
              <select
                onChange={(event) => setNewPricingUnitId(event.currentTarget.value)}
                value={newPricingUnitId}
                name="pricing_unit_id"
                required
              >
                <option disabled value="">Choose unit</option>
                {options.pricingUnits.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            {selectedPricingUnit ? (
              <>
                <label className="request-field">
                  Price per {selectedPricingUnit.label}
                  <input max="99999999.99" min="0.01" name="unit_price" required step="0.01" type="number" />
                </label>
                {isNewProductPricedBySquareFoot ? (
                  <p className="request-photo-help">
                    Coverage is fixed at 1 square foot per square foot.
                  </p>
                ) : (
                  <label className="request-field">
                    Square feet per {selectedPricingUnit.label}
                    <input min="0.000001" name="square_footage_per_unit" required step="any" type="number" />
                  </label>
                )}
              </>
            ) : (
              <p className="request-photo-help">Choose a pricing unit to enter its price and coverage.</p>
            )}
            <label className="request-field">
              Color <span className="request-optional">(optional)</span>
              <input maxLength={50} name="color" />
            </label>
            <label className="request-field">
              Width in inches <span className="request-optional">(optional)</span>
              <input min="0.000001" name="product_width_dimension_inches" step="any" type="number" />
            </label>
            <label className="request-field">
              Length in inches <span className="request-optional">(optional)</span>
              <input min="0.000001" name="product_length_dimension_inches" step="any" type="number" />
            </label>
            <label className="request-field">
              Flooring type
              <select defaultValue="" name="floor_type_id" required>
                <option disabled value="">Choose type</option>
                {options.floorTypes.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className="request-field">
              Manufacturer
              <select defaultValue="" name="manufacturer_id" required>
                <option disabled value="">Choose manufacturer</option>
                {options.manufacturers.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className="request-field request-field-wide">
              Description
              <textarea maxLength={200} name="description" rows={3} />
            </label>
          </div>
          <p className="request-photo-help">
            For package-based pricing, enter coverage from the product packaging specifications.
          </p>
          <div className="request-submit-row">
            <p aria-live="polite" className="form-message">{formMessage}</p>
            <button className="button button-primary request-submit" disabled={isAddingProduct} type="submit">
              {isAddingProduct ? 'Adding…' : 'Add item'}
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="manufacturer-heading" className="catalog-admin-list">
        <div className="catalog-heading">
          <h2 id="manufacturer-heading">Manufacturers</h2>
          <p className="intro">Maintain the brands available when adding catalog items.</p>
        </div>
        <form className="account-form" onSubmit={(event) => void handleAddManufacturer(event)}>
          <label>
            Add manufacturer
            <input maxLength={50} name="manufacturer_name" required />
          </label>
          <div className="request-submit-row">
            <p aria-live="polite" className="form-message">{manufacturerFormMessage}</p>
            <button
              className="button button-primary request-submit"
              disabled={isAddingManufacturer}
              type="submit"
            >
              {isAddingManufacturer ? 'Adding…' : 'Add manufacturer'}
            </button>
          </div>
        </form>
        {options.manufacturers.length === 0 ? (
          <p>No manufacturers yet.</p>
        ) : (
          <ul className="catalog-grid manufacturer-grid">
            {options.manufacturers.map((manufacturer) => (
              <li className="catalog-card" key={manufacturer.id}>
                <form
                  className="account-form"
                  onSubmit={(event) => void handleEditManufacturer(event, manufacturer.id)}
                >
                  <label>
                    Manufacturer name
                    <input
                      defaultValue={manufacturer.label}
                      maxLength={50}
                      name="manufacturer_name"
                      required
                    />
                  </label>
                  <p>
                    Used by {manufacturer.catalog_count} catalog{' '}
                    {manufacturer.catalog_count === 1 ? 'item' : 'items'}.
                  </p>
                  <button
                    className="button button-primary"
                    disabled={savingManufacturerId !== null}
                    type="submit"
                  >
                    {savingManufacturerId === manufacturer.id ? 'Saving…' : 'Save name'}
                  </button>
                  <button
                    className="button button-secondary"
                    disabled={savingManufacturerId !== null || manufacturer.catalog_count > 0}
                    onClick={() => void handleDeleteManufacturer(manufacturer.id, manufacturer.label)}
                    type="button"
                  >
                    Delete
                  </button>
                  {messageManufacturerId === manufacturer.id && manufacturerMessage && (
                    <p aria-live="polite" className="form-message">{manufacturerMessage}</p>
                  )}
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="catalog-products-heading" className="catalog-admin-list">
        <div className="catalog-heading">
          <h2 id="catalog-products-heading">Existing items</h2>
          <p className="intro">Disabled items stay in past requests but won&apos;t appear in the customer catalog.</p>
        </div>
        {products.length === 0 ? (
          <p>No catalog items yet.</p>
        ) : (
          <ul className="catalog-grid">
            {products.map((product) => {
              const isActive = product.is_active !== false && product.is_active !== 0
              return (
                <li className="catalog-card" key={product.id}>
                  <h2>{product.product_name || 'Unnamed product'}</h2>
                  <p>{product.type_name || 'Flooring'} by {product.name || 'Unknown manufacturer'}</p>
                  <p className="catalog-card-price">
                    {product.unit_price === null ? 'Price unavailable' : `$${product.unit_price.toFixed(2)}`}
                    {product.unit_type && <span> / {product.unit_type}</span>}
                  </p>
                  <form
                    className="account-form"
                    onSubmit={(event) => void handleEdit(event, product)}
                  >
                    <label>
                      Product name
                      <input defaultValue={product.product_name ?? ''} maxLength={50} name="product_name" required />
                    </label>
                    <label>
                      Color <span className="request-optional">(optional)</span>
                      <input defaultValue={product.color ?? ''} maxLength={50} name="color" />
                    </label>
                    <label>
                      Width in inches <span className="request-optional">(optional)</span>
                      <input
                        defaultValue={product.product_width_dimension_inches ?? ''}
                        min="0.000001"
                        name="product_width_dimension_inches"
                        step="any"
                        type="number"
                      />
                    </label>
                    <label>
                      Length in inches <span className="request-optional">(optional)</span>
                      <input
                        defaultValue={product.product_length_dimension_inches ?? ''}
                        min="0.000001"
                        name="product_length_dimension_inches"
                        step="any"
                        type="number"
                      />
                    </label>
                    <label>
                      Description
                      <textarea defaultValue={product.description ?? ''} maxLength={200} name="description" rows={3} />
                    </label>
                    <label>
                      Price per {product.unit_type || 'unit'}
                      <input
                        defaultValue={product.unit_price ?? ''}
                        max="99999999.99"
                        min="0.000001"
                        name="unit_price"
                        required
                        step="0.01"
                        type="number"
                      />
                    </label>
                    {isSquareFootUnit(product.unit_type) ? (
                      <p className="request-photo-help">
                        Coverage is fixed at 1 square foot per square foot.
                      </p>
                    ) : (
                      <label>
                        Square feet per {product.unit_type || 'unit'}
                        <input
                          defaultValue={product.square_footage_per_unit ?? ''}
                          required
                          min="0.000001"
                          name="square_footage_per_unit"
                          step="any"
                          type="number"
                        />
                      </label>
                    )}
                    <button
                      className="button button-primary"
                      disabled={savingProductId !== null}
                      type="submit"
                    >
                      {savingProductId === product.id ? 'Saving…' : 'Save changes'}
                    </button>
                  </form>
                  <p>
                    Status: <strong>{isActive ? 'Active' : 'Disabled'}</strong>
                  </p>
                  <button
                    className="button button-secondary"
                    disabled={savingProductId !== null}
                    onClick={() => void handleActiveChange(product.id, !isActive)}
                    type="button"
                  >
                    {isActive ? 'Disable item' : 'Enable item'}
                  </button>
                  {messageProductId === product.id && productMessage && (
                    <p aria-live="polite" className="form-message">{productMessage}</p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </WorkspacePage>
  )
}

export default AnnaCatalogPage
