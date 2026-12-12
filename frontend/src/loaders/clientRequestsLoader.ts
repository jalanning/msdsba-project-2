import { redirect } from 'react-router'
import type { QuoteLineItem } from '../shared/quotePricing'

export type ClientRequestStatus =
  | 'pending'
  | 'rejected'
  | 'awaiting_client'
  | 'awaiting_anna'
  | 'accepted'
  | 'declined'

export type ClientRequestQuote = {
  id: number
  version_number: number
  installation_date: string | null
  estimated_material_cost: number
  estimated_labor_cost: number
  total_extra_costs: number
  total_discounts: number
  final_estimated_total: number
  line_items: QuoteLineItem[]
}

export type ClientRequest = {
  id: number
  budget: number
  address: string
  installation_date: string | null
  status: ClientRequestStatus
  rejection: { reason: string } | null
  quote: ClientRequestQuote | null
}

export async function clientRequestsLoader(): Promise<ClientRequest[]> {
  const token = window.sessionStorage.getItem('authToken')
  if (!token) {
    throw redirect('/login')
  }

  const response = await fetch('http://localhost:5050/api/client/requests', {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!response.ok) {
    throw new Error(`Failed to load your requests (${response.status}).`)
  }

  const requestsResponse: { data: ClientRequest[] } = await response.json()
  return requestsResponse.data
}
