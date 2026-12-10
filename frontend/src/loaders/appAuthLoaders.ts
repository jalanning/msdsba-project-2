import { redirect, type LoaderFunction } from 'react-router'

function requireSession(storageKey: string, loginPath: string): LoaderFunction {
  return async () => {
    const verifyEndpoint = storageKey === 'annaAuthToken' ? '/api/verify-admin-login' : '/api/verify-login'
    const token = window.sessionStorage.getItem(storageKey)

    if (!token) {
      throw redirect(loginPath)
    }

    const response = await fetch(`http://localhost:5050${verifyEndpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      }
    })
    if (response.status === 401) {
      throw redirect(loginPath)
    }

    return null
  }
}

export const requireClient = requireSession('authToken', '/login')
export const requireAnna = requireSession('annaAuthToken', '/admin-login')
