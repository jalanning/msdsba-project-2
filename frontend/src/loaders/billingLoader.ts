import { redirect, type LoaderFunctionArgs } from 'react-router'
import type { Order } from './ordersLoader'

export type BillAdjustment = {
  id: number
  description: string
  adjustment_type: 'base' | 'charge' | 'discount' | 'credit'
  amount: number | string
  client_approved: boolean
  created_at: string
}

export type BillResponse = {
  id: number
  actor: 'client' | 'anna'
  response_type: 'dispute' | 'explanation' | 'charge' | 'discount' | 'credit'
  note: string
  parent_response_id: number | null
  created_at: string
}

export type BillPayment = {
  id: number
  amount: number | string
  status: 'succeeded' | 'failed'
  payment_reference: string
  card_last_four: string | null
  paid_at: string
}

export type Bill = {
  id: number
  order_id: number
  status: 'issued' | 'disputed' | 'paid' | 'superseded'
  total: number | string
  version_number: number
  issued_at: string
  due_date: string
  is_overdue: boolean
  address: string
  client_id: number
  first_name: string
  last_name: string
  has_saved_card: boolean
  adjustments: BillAdjustment[]
  responses: BillResponse[]
  payments: BillPayment[]
}

export type AdminBillingData = {
  orders: Order[]
  bills: Bill[]
}

async function fetchData<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error(`Failed to load billing data (${response.status}).`)
  }
  const result: { data: T } = await response.json()
  return result.data
}

export async function adminBillingLoader(): Promise<AdminBillingData> {
  const token = window.sessionStorage.getItem('annaAuthToken')
  if (!token) throw redirect('/admin-login')

  const [orders, bills] = await Promise.all([
    fetchData<Order[]>('http://localhost:5050/api/orders', token),
    fetchData<Bill[]>('http://localhost:5050/api/bills', token),
  ])
  return {orders, bills}
}

export async function clientBillingLoader(): Promise<Bill[]> {
  const token = window.sessionStorage.getItem('authToken')
  if (!token) throw redirect('/login')
  return fetchData<Bill[]>('http://localhost:5050/api/client/bills', token)
}

export async function adminBillLoader({params}: LoaderFunctionArgs): Promise<Bill> {
  const token = window.sessionStorage.getItem('annaAuthToken')
  if (!token) throw redirect('/admin-login')
  const billId = params.billId
  if (!billId || !/^[1-9]\d*$/.test(billId)) {
    throw new Response('Invalid bill ID', {status: 400})
  }
  return fetchData<Bill>(`http://localhost:5050/api/bills/${billId}`, token)
}

export async function clientBillLoader({params}: LoaderFunctionArgs): Promise<Bill> {
  const token = window.sessionStorage.getItem('authToken')
  if (!token) throw redirect('/login')
  const billId = params.billId
  if (!billId || !/^[1-9]\d*$/.test(billId)) {
    throw new Response('Invalid bill ID', {status: 400})
  }
  return fetchData<Bill>(`http://localhost:5050/api/client/bills/${billId}`, token)
}
