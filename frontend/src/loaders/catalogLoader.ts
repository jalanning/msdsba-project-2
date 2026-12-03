import type { FlooringProduct } from '../shared/FlooringProduct'

const catalogProducts: FlooringProduct[] = [
  { id: 1, name: 'Solid oak hardwood', pricePerSquareFoot: 7.5 },
  { id: 2, name: 'Luxury vinyl plank', pricePerSquareFoot: 4.25 },
  {
    id: 3,
    name: 'Porcelain tile',
    pricePerSquareFoot: 3.95,
    size: { widthInches: 12, lengthInches: 24 },
  },
  {
    id: 4,
    name: 'Ceramic tile',
    pricePerSquareFoot: 2.75,
    size: { widthInches: 12, lengthInches: 12 },
  },
  { id: 5, name: 'Carpet', pricePerSquareFoot: 3.25 },
]

export async function catalogLoader(): Promise<FlooringProduct[]> {
  return catalogProducts
}
