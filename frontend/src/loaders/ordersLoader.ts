import { redirect } from 'react-router'

export type OrderStatus = 'scheduled' | 'completed' | 'cancelled'

export type OrderLineItem = {
  id: number
  note: string | null
  price: number | string | null
}

export type OrderQuote = {
  id: number
  version_number: number
  material_cost: number | string
  material_quantity_sqft: number | string | null
  material_waste_percentage: number | string
  removal_quantity_sqft: number | string
  removal_cost: number | string
  labor_cost: number | string
  misc_cost: number | string
  line_items: OrderLineItem[]
}

export type Order = {
  id: number
  status: OrderStatus
  install_date: string | null
  completion_date: string | null
  request_id: number
  address: string
  first_name: string
  last_name: string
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
