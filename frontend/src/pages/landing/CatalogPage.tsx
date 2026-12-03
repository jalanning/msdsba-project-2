import { useLoaderData } from 'react-router'
import { catalogLoader } from '../../loaders/catalogLoader'

function CatalogPage() {
  const products = useLoaderData<typeof catalogLoader>()

  return (
    <main className="catalog-page" aria-labelledby="catalog-heading">
      <div className="catalog-heading">
        <p className="eyebrow">Explore our selection</p>
        <h1 id="catalog-heading">Flooring for <span>everyday living.</span></h1>
        <p className="intro">
          Compare popular flooring styles and starting prices. We&apos;re happy to
          help you find the right fit for your home.
        </p>
      </div>
      <ul className="catalog-grid" aria-label="Flooring products">
        {products.map((product, index) => (
          <li className="catalog-card" key={`${product.product_name}-${index}`}>
            <h2>{product.product_name ?? 'Unnamed product'}</h2>
            <p>{product.type_name ?? 'Flooring'} by {product.name ?? 'Unknown manufacturer'}</p>
            {product.product_width_dimension_inches !== null &&
              product.product_length_dimension_inches !== null && (
              <p className="catalog-card-size">
                {product.product_width_dimension_inches}&quot; ×{' '}
                {product.product_length_dimension_inches}&quot;
              </p>
            )}
            <p className="catalog-card-price">
              {product.unit_price === null ? 'Price unavailable' : `$${product.unit_price.toFixed(2)}`}
              {product.unit_type && <span> / {product.unit_type}</span>}
            </p>
            {product.square_footage_per_unit !== null && (
              <p>{product.square_footage_per_unit} sq. ft. per unit</p>
            )}
            {product.color && <p>Color: {product.color}</p>}
            {product.description && <p>{product.description}</p>}
          </li>
        ))}
      </ul>
      <p className="catalog-disclaimer">
        Prices are shown per listed unit. Installation and other project costs
        may vary.
      </p>
    </main>
  )
}

export default CatalogPage
