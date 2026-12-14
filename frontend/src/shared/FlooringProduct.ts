export type FlooringProduct = {
  id: number
  product_name: string | null
  type_name: string | null
  name: string | null
  color: string | null
  unit_type: string | null
  unit_price: number | null
  product_width_dimension_inches: number | null
  product_length_dimension_inches: number | null
  square_footage_per_unit: number | null
  description: string | null
  is_active?: boolean | number
}
