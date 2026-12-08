import { useState, type SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router'

function AdminLoginPage() {
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const formData = new FormData(event.currentTarget)
    setIsSubmitting(true)
    try {
      const response = await fetch('http://localhost:5050/api/admin/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: formData.get('email'),
          password: formData.get('password'),
        }),
      })
      const result: { success?: boolean; token?: string; error?: string } = await response.json()

      if (response.status === 401) {
        setMessage('Email or password is incorrect.')
        return
      }
      if (!response.ok || !result.success || !result.token) {
        throw new Error(result.error || 'Admin sign in failed.')
      }

      sessionStorage.setItem('annaAuthToken', result.token)
      navigate('/admin', { replace: true })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to sign in. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="account-area">
      <div className="account-card">
        <Link className="back-link" to="/">← Back to home</Link>
        <p className="eyebrow">Team access</p>
        <h1 id="account-heading">Admin login</h1>
        <p className="account-intro">
          Sign in to access the administration area.
        </p>

        <form className="account-form" onSubmit={handleSubmit}>
          <label>
            Email address
            <input autoComplete="email" name="email" required type="email" />
          </label>
          <label>
            Password
            <input
              autoComplete="current-password"
              minLength={8}
              name="password"
              required
              type="password"
            />
          </label>
          <button className="button button-primary account-submit" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Logging in…' : 'Log in'}
          </button>
          <p className="form-message" aria-live="polite">{message}</p>
        </form>

        <nav className="account-links" aria-label="Other account options">
          <Link to="/login">Customer login</Link>
        </nav>
      </div>
    </main>
  )
}

export default AdminLoginPage
