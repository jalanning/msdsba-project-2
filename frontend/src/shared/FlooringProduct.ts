export type FlooringProduct = {
  id: string
  name: string
  pricePerSquareFoot: number
  size?: {
    widthInches: number
    lengthInches: number
  }
}
