export type FlooringProduct = {
  id: number
  name: string
  pricePerSquareFoot: number
  size?: {
    widthInches: number
    lengthInches: number
  }
}
