import type { FlooringProduct } from '../shared/FlooringProduct'



export async function catalogLoader(): Promise<FlooringProduct[]> {
  const response = await fetch('http://localhost:5050/api/catalog')
  console.log("catalogLoader: response.status = " + response.status, response)
  const catalogResponse: { data: FlooringProduct[] } = await response.json()


  return catalogResponse.data
}
