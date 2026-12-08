import { redirect } from 'react-router'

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
  material_cost: number
  material_quantity_sqft: number | null
  material_waste_percentage: number
  removal_quantity_sqft: number
  removal_cost: number
  installation_date: string | null
  labor_cost: number
  misc_cost: number
  line_items: Array<{ id: number; note: string | null; price: number | string | null }>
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
