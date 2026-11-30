import type { FlooringProduct } from '../shared/FlooringProduct'

const catalogProducts: FlooringProduct[] = [
  { id: 'solid-oak', name: 'Solid oak hardwood', pricePerSquareFoot: 7.5 },
  { id: 'luxury-vinyl-plank', name: 'Luxury vinyl plank', pricePerSquareFoot: 4.25 },
  {
    id: 'porcelain-tile',
    name: 'Porcelain tile',
    pricePerSquareFoot: 3.95,
    size: { widthInches: 12, lengthInches: 24 },
  },
  {
    id: 'ceramic-tile',
    name: 'Ceramic tile',
    pricePerSquareFoot: 2.75,
    size: { widthInches: 12, lengthInches: 12 },
  },
  { id: 'carpet', name: 'Carpet', pricePerSquareFoot: 3.25 },
]

export async function catalogLoader(): Promise<FlooringProduct[]> {
  return catalogProducts
}
