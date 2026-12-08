import { useRef, useState, type ChangeEvent, type SubmitEvent } from 'react'
import { Link, useLoaderData } from 'react-router'
import { catalogLoader } from '../../loaders/catalogLoader'

const MAX_PHOTOS = 5
const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024
const SUPPORTED_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp'])

type RoomDraft = {
  id: number
  name: string
  measurement: 'dimensions' | 'area'
  length: string
  width: string
  squareFootage: string
  productId: string
  currentFlooring: string
  removalRequired: boolean
  preference: string
}

function createRoom(id: number): RoomDraft {
  return {
    id,
    name: '',
    measurement: 'dimensions',
    length: '',
    width: '',
    squareFootage: '',
    productId: '',
    currentFlooring: '',
    removalRequired: false,
    preference: '',
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error(`Unable to read ${file.name}.`))
      }
    }
    reader.onerror = () => reject(reader.error || new Error(`Unable to read ${file.name}.`))
    reader.readAsDataURL(file)
  })
}

function NewRequestPage() {
  const products = useLoaderData<typeof catalogLoader>()
  const nextRoomId = useRef(2)
  const [rooms, setRooms] = useState<RoomDraft[]>([createRoom(1)])
  const [selectedPhotos, setSelectedPhotos] = useState<File[]>([])
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function updateRoom(id: number, updates: Partial<RoomDraft>) {
    setRooms((currentRooms) =>
      currentRooms.map((room) => room.id === id ? { ...room, ...updates } : room),
    )
  }

  function addRoom() {
    setRooms((currentRooms) => [...currentRooms, createRoom(nextRoomId.current++)])
  }

  function removeRoom(id: number) {
    setRooms((currentRooms) => currentRooms.filter((room) => room.id !== id))
  }

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const files = Array.from(input.files ?? [])
    input.value = ''

    if (files.length > MAX_PHOTOS) {
      setMessage(`Choose no more than ${MAX_PHOTOS} photos.`)
      return
    }
    const invalidFile = files.find((file) => (
      !SUPPORTED_PHOTO_TYPES.has(file.type)
      || file.size === 0
      || file.size > MAX_PHOTO_SIZE_BYTES
    ))
    if (invalidFile) {
      setMessage('Photos must be non-empty JPEG, PNG, GIF, or WebP images no larger than 5 MB each.')
      return
    }

    setSelectedPhotos(files)
    setMessage('')
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const form = event.currentTarget
    const formData = new FormData(form)
    const token = sessionStorage.getItem('authToken')
    if (!token) {
      setMessage('Your session has expired. Please log in again before submitting.')
      return
    }

    const requestRooms = rooms.map((room) => ({
      room_type: room.name,
      square_footage: room.measurement === 'dimensions'
        ? Number(room.length) * Number(room.width)
        : Number(room.squareFootage),
      catalog_id: Number(room.productId),
      material_current: room.currentFlooring,
      preference_design: room.preference,
      removal_required: room.removalRequired,
    }))

    setIsSubmitting(true)
    try {
      const photoData = await Promise.all(selectedPhotos.map(readFileAsDataUrl))
      const response = await fetch('http://localhost:5050/api/request', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          address: formData.get('address'),
          installation_date: formData.get('installationDate'),
          budget: Number(formData.get('budget')),
          notes: formData.get('notes'),
          rooms: requestRooms,
          photos: photoData,
        }),
      })
      const result: { data?: number; error?: string } = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Unable to submit your request.')
      }

      setMessage('Your flooring request has been submitted. We\'ll be in touch soon.')
      setRooms([createRoom(nextRoomId.current++)])
      setSelectedPhotos([])
      form.reset()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to submit your request. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="request-page">
      <header className="request-heading">
        <p className="eyebrow">Client account</p>
        <h1 id="request-heading">Tell us about your <span>project.</span></h1>
        <p className="intro">
          Share a few details about your flooring project. Add each room or area
          and the flooring you have in mind.
        </p>
        <p className="request-catalog-link">
          Not sure which material to choose? <Link to="/catalog">Browse the catalog</Link>
        </p>
      </header>

      <form className="request-form" onSubmit={handleSubmit}>
        <section className="request-section" aria-labelledby="project-details-heading">
          <div className="request-section-heading">
            <span className="request-step" aria-hidden="true">01</span>
            <div>
              <h2 id="project-details-heading">Project details</h2>
              <p>Where and when would you like the work done?</p>
            </div>
          </div>

          <div className="request-fields">
            <label className="request-field request-field-wide">
              Service address
              <input autoComplete="street-address" name="address" required type="text" />
            </label>
            <label className="request-field">
              Preferred installation date
              <input name="installationDate" required type="date" />
            </label>
            <label className="request-field">
              Proposed budget
              <span className="request-input-prefix">
                <span aria-hidden="true">$</span>
                <input min="0" name="budget" required step="0.01" type="number" />
              </span>
            </label>
          </div>
        </section>

        <section className="request-section" aria-labelledby="areas-heading">
          <div className="request-section-heading request-areas-heading">
            <span className="request-step" aria-hidden="true">02</span>
            <div>
              <h2 id="areas-heading">Rooms &amp; flooring areas</h2>
              <p>Add one or more areas to include in your project.</p>
            </div>
          </div>

          <div className="request-room-list">
            {rooms.map((room, index) => (
              <fieldset className="request-room" key={room.id}>
                <legend className="request-room-legend">
                  <span>Area {index + 1}</span>
                  {rooms.length > 1 && (
                    <button
                      className="request-remove"
                      onClick={() => removeRoom(room.id)}
                      type="button"
                    >
                      Remove
                    </button>
                  )}
                </legend>

                <div className="request-fields">
                  <label className="request-field request-field-wide">
                    Room or area name
                    <input
                      onChange={(event) => updateRoom(room.id, { name: event.target.value })}
                      placeholder="e.g. Kitchen, upstairs hallway"
                      required
                      type="text"
                      value={room.name}
                    />
                  </label>

                  <fieldset className="request-measurement">
                    <legend>How would you like to provide the area?</legend>
                    <div className="request-choice-row">
                      <label>
                        <input
                          checked={room.measurement === 'dimensions'}
                          name={`measurement-${room.id}`}
                          onChange={() => updateRoom(room.id, { measurement: 'dimensions' })}
                          type="radio"
                        />
                        Length and width
                      </label>
                      <label>
                        <input
                          checked={room.measurement === 'area'}
                          name={`measurement-${room.id}`}
                          onChange={() => updateRoom(room.id, { measurement: 'area' })}
                          type="radio"
                        />
                        Total square footage
                      </label>
                    </div>
                  </fieldset>

                  {room.measurement === 'dimensions' ? (
                    <>
                      <label className="request-field">
                        Length (ft)
                        <input
                          min="0.01"
                          onChange={(event) => updateRoom(room.id, { length: event.target.value })}
                          required
                          step="0.01"
                          type="number"
                          value={room.length}
                        />
                      </label>
                      <label className="request-field">
                        Width (ft)
                        <input
                          min="0.01"
                          onChange={(event) => updateRoom(room.id, { width: event.target.value })}
                          required
                          step="0.01"
                          type="number"
                          value={room.width}
                        />
                      </label>
                    </>
                  ) : (
                    <label className="request-field">
                      Total area (sq. ft.)
                      <input
                        min="0.01"
                        onChange={(event) => updateRoom(room.id, { squareFootage: event.target.value })}
                        required
                        step="0.01"
                        type="number"
                        value={room.squareFootage}
                      />
                    </label>
                  )}

                  <label className="request-field request-field-wide">
                    Desired flooring
                    <select
                      onChange={(event) => updateRoom(room.id, { productId: event.target.value })}
                      required
                      value={room.productId}
                    >
                      <option value="">Choose a catalog product</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.product_name ?? 'Unnamed product'} —{' '}
                          {product.unit_price === null
                            ? 'Price unavailable'
                            : `$${product.unit_price.toFixed(2)}`}
                          {product.unit_type && ` / ${product.unit_type}`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="request-field">
                    Current flooring
                    <select
                      onChange={(event) => updateRoom(room.id, { currentFlooring: event.target.value })}
                      value={room.currentFlooring}
                    >
                      <option value="">Not applicable / not sure</option>
                      <option>Carpet</option>
                      <option>Hardwood</option>
                      <option>Laminate</option>
                      <option>Tile</option>
                      <option>Vinyl</option>
                      <option>Other</option>
                    </select>
                  </label>
                  <label className="request-field">
                    Installation preference <span className="request-optional">(optional)</span>
                    <input
                      onChange={(event) => updateRoom(room.id, { preference: event.target.value })}
                      placeholder="e.g. diagonal pattern"
                      type="text"
                      value={room.preference}
                    />
                  </label>
                  <label className="request-checkbox">
                    <input
                      checked={room.removalRequired}
                      onChange={(event) => updateRoom(room.id, { removalRequired: event.target.checked })}
                      type="checkbox"
                    />
                    Existing flooring needs to be removed
                  </label>
                </div>
              </fieldset>
            ))}
          </div>

          <button className="request-add-area" onClick={addRoom} type="button">
            <span aria-hidden="true">+</span> Add another room or area
          </button>
        </section>

        <section className="request-section" aria-labelledby="notes-heading">
          <div className="request-section-heading">
            <span className="request-step" aria-hidden="true">03</span>
            <div>
              <h2 id="notes-heading">Anything else?</h2>
              <p>Share any details that will help us understand your project.</p>
            </div>
          </div>
          <label className="request-field">
            Notes <span className="request-optional">(optional)</span>
            <textarea maxLength={400} name="notes" rows={4} />
          </label>
        </section>

        <section className="request-section" aria-labelledby="photos-heading">
          <div className="request-section-heading">
            <span className="request-step" aria-hidden="true">04</span>
            <div>
              <h2 id="photos-heading">Project photos</h2>
              <p>Show us the rooms or existing flooring to help us understand your project.</p>
            </div>
          </div>
          <label className="request-field">
            Add photos <span className="request-optional">(optional)</span>
            <input
              accept="image/jpeg,image/png,image/gif,image/webp"
              multiple
              onChange={handlePhotoChange}
              type="file"
            />
          </label>
          <p className="request-photo-help">
            Choose up to {MAX_PHOTOS} JPEG, PNG, GIF, or WebP images, up to 5 MB each.
          </p>
          {selectedPhotos.length > 0 && (
            <ul className="request-photo-files">
              {selectedPhotos.map((photo, index) => (
                <li key={`${photo.name}-${photo.lastModified}-${index}`}>
                  <span>{photo.name} ({(photo.size / (1024 * 1024)).toFixed(2)} MB)</span>
                  <button
                    className="request-remove"
                    onClick={() => setSelectedPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))}
                    type="button"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="request-submit-row">
          <p className="form-message" aria-live="polite" role="status">{message}</p>
          <button className="button button-primary request-submit" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Submitting request…' : 'Submit flooring request'}
          </button>
        </div>
      </form>
    </main>
  )
}

export default NewRequestPage
