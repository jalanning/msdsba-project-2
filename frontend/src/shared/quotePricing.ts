export type QuoteLineItemCategory = 'material' | 'labor' | 'other' | 'discount'

export type QuoteLineItem = {
  id: number
  room_id: number | null
  catalog_id?: number | null
  catalog_square_footage_per_unit?: number | string | null
  category: QuoteLineItemCategory
  description: string
  base_sqft: number | string | null
  waste_pct: number | string
  quantity: number | string
  unit: string
  unit_price: number | string
  line_total: number | string
}

type QuotePricing = {
  estimated_material_cost: number | string
  estimated_labor_cost: number | string
  total_extra_costs: number | string
  total_discounts: number | string
  final_estimated_total: number | string
  line_items?: QuoteLineItem[]
}

export function getQuoteTotal(quote: QuotePricing): number {
  return Number(Number(quote.final_estimated_total).toFixed(2))
}

export function getLineItemTotal(
  item: Pick<QuoteLineItem, 'quantity' | 'unit_price'>,
): number {
  return Number((Number(item.quantity) * Number(item.unit_price)).toFixed(2))
}

export function getMaterialQuantity(
  baseSquareFeet: number,
  wastePercent: number,
  squareFeetPerUnit: number,
  unitType: string,
): number {
  const requiredSquareFeet = baseSquareFeet * (1 + wastePercent / 100)
  if (unitType === 'Square Foot') {
    return Number(requiredSquareFeet.toFixed(2))
  }
  return Math.ceil(requiredSquareFeet / squareFeetPerUnit - 1e-10)
}
