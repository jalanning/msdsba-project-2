import { redirect, type LoaderFunctionArgs } from 'react-router'

export type RequestStatus =
  | 'pending'
  | 'rejected'
  | 'awaiting_client'
  | 'awaiting_anna'
  | 'accepted'
  | 'declined'

export type QuoteCounterProposal = {
  id: number
  note: string | null
  material_cost: number | null
  material_quantity_sqft: number | null
  removal_quantity_sqft: number | null
  installation_date: string | null
  labor_cost: number | null
  misc_cost: number | null
}

export type QuoteLineItem = {
  id: number
  note: string | null
  price: number | string | null
}

export type QuoteVersion = {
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
  line_items: QuoteLineItem[]
  created_at: string
  client_response: {
    response: 'accepted' | 'countered' | 'declined'
    date: string
  } | null
  counter_proposal: QuoteCounterProposal | null
}

export type RequestDetailProduct = {
  id: number
  product_name: string | null
  type_name: string | null
  manufacturer_name: string | null
  color: string | null
  unit_type: string | null
  unit_price: number | null
  product_width_dimension_inches: number | null
  product_length_dimension_inches: number | null
  square_footage_per_unit: number | null
  description: string | null
}

export type RequestDetailRoom = {
  id: number
  room_type: string | null
  square_footage: number | null
  material_current: string | null
  preference_design: string | null
  removal_required: boolean | number
  product: RequestDetailProduct | null
}

export type RequestDetailPhoto = {
  photo_number: number
  mime_type: string | null
  data_url: string | null
}

export type RequestDetail = {
  status: RequestStatus
  request: {
    id: number
    first_name: string
    last_name: string
    budget: number
    notes: string | null
    address: string
    installation_date: string | null
  }
  rooms: RequestDetailRoom[]
  photos: RequestDetailPhoto[]
  rejection: {
    reason: string
    rejected_at: string
  } | null
  quote: {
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
    line_items: QuoteLineItem[]
  } | null
  quoteHistory: QuoteVersion[]
  counterProposal: QuoteCounterProposal | null
}

export async function requestDetailLoader({
  params,
}: LoaderFunctionArgs): Promise<RequestDetail> {
  const token = window.sessionStorage.getItem('annaAuthToken')
  if (!token) {
    throw redirect('/admin-login')
  }

  const requestId = params.requestId
  if (!requestId || !/^[1-9]\d*$/.test(requestId)) {
    throw new Response('Invalid request ID', { status: 400 })
  }

  const response = await fetch(`http://localhost:5050/api/requests/${requestId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (response.status === 404) {
    throw new Response('Request not found', { status: 404 })
  }
  if (!response.ok) {
    throw new Error(`Failed to load request (${response.status}).`)
  }

  const requestResponse: { data: RequestDetail } = await response.json()
  return requestResponse.data
}
