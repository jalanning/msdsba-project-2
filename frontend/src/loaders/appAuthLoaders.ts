import { redirect, type LoaderFunction } from 'react-router'

function requireSession(storageKey: string, loginPath: string): LoaderFunction {
  return () => {
    if (!window.sessionStorage.getItem(storageKey)) {
      throw redirect(loginPath)
    }

    return null
  }
}

export const requireClient = requireSession('authToken', '/login')
export const requireAnna = requireSession('annaAuthToken', '/admin-login')
