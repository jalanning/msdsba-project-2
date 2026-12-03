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
        {products.map((product) => (
          <li className="catalog-card" key={product.id}>
            <h2>{product.name}</h2>
            {product.size && (
              <p className="catalog-card-size">
                {product.size.widthInches}&quot; × {product.size.lengthInches}&quot; tile
              </p>
            )}
            <p className="catalog-card-price">
              ${product.pricePerSquareFoot.toFixed(2)}
              <span> / sq. ft.</span>
            </p>
          </li>
        ))}
      </ul>
      <p className="catalog-disclaimer">
        Prices shown are per square foot. Installation and other project costs
        may vary.
      </p>
    </main>
  )
}

export default CatalogPage
