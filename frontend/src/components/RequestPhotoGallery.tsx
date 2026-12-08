import type { RequestDetailPhoto } from '../loaders/requestDetailLoader'

type RequestPhotoGalleryProps = {
  photos: RequestDetailPhoto[]
}

function RequestPhotoGallery({ photos }: RequestPhotoGalleryProps) {
  return (
    <section aria-label="Uploaded project photos">
      <h2>Project photos</h2>
      {photos.length === 0 ? (
        <p>No photos were attached to this request.</p>
      ) : (
        <ul className="request-photo-grid">
          {photos.map((photo) => (
            <li key={photo.photo_number}>
              {photo.data_url ? (
                <figure>
                  <img
                    alt={`Photo ${photo.photo_number} attached to this request`}
                    decoding="async"
                    loading="lazy"
                    src={photo.data_url}
                  />
                  <figcaption>Photo {photo.photo_number}</figcaption>
                </figure>
              ) : (
                <p>Photo {photo.photo_number} cannot be previewed.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default RequestPhotoGallery
