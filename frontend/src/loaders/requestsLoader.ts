import { redirect } from 'react-router'
import type { RequestStatus } from './requestDetailLoader'

export type ClientRequest = {
  id: number
  first_name: string
  last_name: string
  budget: number
  notes: string | null
  address: string
  installation_date: string
  status: RequestStatus
}

export async function requestsLoader(): Promise<ClientRequest[]> {
  const token = window.sessionStorage.getItem('annaAuthToken')
  if (!token) {
    throw redirect('/admin-login')
  }

  const response = await fetch('http://localhost:5050/api/requests', {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!response.ok) {
    throw new Error(`Failed to load requests (${response.status}).`)
  }

  const requestsResponse: { data: ClientRequest[] } = await response.json()
  return requestsResponse.data
}
