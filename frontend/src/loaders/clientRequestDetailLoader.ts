import { redirect, type LoaderFunctionArgs } from 'react-router'
import type { RequestDetail } from './requestDetailLoader'

export async function clientRequestDetailLoader({
  params,
}: LoaderFunctionArgs): Promise<RequestDetail> {
  const token = window.sessionStorage.getItem('authToken')
  if (!token) {
    throw redirect('/login')
  }

  const requestId = params.requestId
  if (!requestId || !/^[1-9]\d*$/.test(requestId)) {
    throw new Response('Invalid request ID', { status: 400 })
  }

  const response = await fetch(`http://localhost:5050/api/client/requests/${requestId}`, {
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
