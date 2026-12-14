import type { FlooringProduct } from '../shared/FlooringProduct'

export type CatalogOption = {
  id: number
  label: string
}

export type ManufacturerOption = CatalogOption & {
  catalog_count: number
}

export async function catalogLoader(): Promise<FlooringProduct[]> {
  const response = await fetch('http://localhost:5050/api/catalog')
  if (!response.ok) {
    throw new Error(`Unable to load catalog (${response.status}).`)
  }
  const catalogResponse: { data: FlooringProduct[] } = await response.json()

  return catalogResponse.data
}

export type AdminCatalogData = {
  products: FlooringProduct[]
  options: {
    floorTypes: CatalogOption[]
    manufacturers: ManufacturerOption[]
    pricingUnits: CatalogOption[]
  }
}

export async function adminCatalogLoader(): Promise<AdminCatalogData> {
  const token = window.sessionStorage.getItem('annaAuthToken')
  if (!token) {
    throw new Error('Your admin session has expired. Please log in again.')
  }

  const response = await fetch('http://localhost:5050/api/admin/catalog', {
    headers: { Authorization: `Bearer ${token}` },
  })
  const result: { data?: AdminCatalogData; error?: string } = await response.json()
  if (!response.ok || !result.data) {
    throw new Error(result.error || `Unable to load catalog (${response.status}).`)
  }
  return result.data
}
