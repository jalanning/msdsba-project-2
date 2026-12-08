type QuotePricing = {
  material_cost: number | string
  removal_cost: number | string
  material_waste_percentage: number | string
  labor_cost: number | string
  misc_cost: number | string
  line_items?: Array<{ price: number | string | null }>
}

export function getMaterialWasteCost(quote: Pick<QuotePricing, 'material_cost' | 'material_waste_percentage'>): number {
  const wasteCents = Number(quote.material_cost) * Number(quote.material_waste_percentage)
  return Math.round(wasteCents) / 100
}

export function getQuoteAdditionalChargesTotal(quote: Pick<QuotePricing, 'misc_cost' | 'line_items'>): number {
  return Number((
    Number(quote.misc_cost)
    + (quote.line_items ?? []).reduce((total, item) => total + Number(item.price), 0)
  ).toFixed(2))
}

export function getQuoteTotal(quote: QuotePricing): number {
  return Number((
    Number(quote.material_cost)
    + getMaterialWasteCost(quote)
    + Number(quote.removal_cost)
    + Number(quote.labor_cost)
    + getQuoteAdditionalChargesTotal(quote)
  ).toFixed(2))
}
