import { redirect } from 'react-router'
import type { QuoteLineItem } from '../shared/quotePricing'

export type OrderStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled'

export type OrderMaterialUsage = {
  line_item_id: number
  actual_installed_sqft: number | string | null
  actual_material_sqft: number | string | null
}

export type OrderQuote = {
  id: number
  version_number: number
  installation_date: string | null
  estimated_material_cost: number | string
  estimated_labor_cost: number | string
  total_extra_costs: number | string
  total_discounts: number | string
  final_estimated_total: number | string
  line_items: QuoteLineItem[]
}

export type Order = {
  id: number
  status: OrderStatus
  install_date: string | null
  actual_install_date: string | null
  completion_date: string | null
  completion_notes: string | null
  request_id: number
  address: string
  first_name: string
  last_name: string
  material_usage: OrderMaterialUsage[]
  quote: OrderQuote
}

export async function clientOrdersLoader(): Promise<Order[]> {
  const token = window.sessionStorage.getItem('authToken')
  if (!token) {
    throw redirect('/login')
  }

  const response = await fetch('http://localhost:5050/api/client/orders', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error(`Failed to load your orders (${response.status}).`)
  }

  const ordersResponse: { data: Order[] } = await response.json()
  return ordersResponse.data
}

export async function adminOrdersLoader(): Promise<Order[]> {
  const token = window.sessionStorage.getItem('annaAuthToken')
  if (!token) {
    throw redirect('/admin-login')
  }

  const response = await fetch('http://localhost:5050/api/orders', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error(`Failed to load orders (${response.status}).`)
  }

  const ordersResponse: { data: Order[] } = await response.json()
  return ordersResponse.data
}
