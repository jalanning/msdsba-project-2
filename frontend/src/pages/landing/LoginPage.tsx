import { useState, type SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router'

function LoginPage() {
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const formData = new FormData(event.currentTarget)
    setIsSubmitting(true)
    try {
      const response = await fetch('http://localhost:5050/api/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: formData.get('email'),
          password: formData.get('password'),
        }),
      })
      const result: { success?: boolean; token?: string } = await response.json()

      if (response.status === 401) {
        setMessage('Email or password is incorrect.')
        return
      }
      if (!response.ok || !result.success || !result.token) {
        console.log(response, result)
        throw new Error('Sign in failed.')
      }

      sessionStorage.setItem('authToken', result.token)
      navigate('/app', { replace: true })
    } catch {
      setMessage('Unable to log in. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="account-area">
      <div className="account-card">
        <Link className="back-link" to="/">← Back to home</Link>
        <p className="eyebrow">Anna&apos;s Flooring</p>
        <h1 id="account-heading">Welcome back</h1>
        <p className="account-intro">
          Sign in to continue to your customer account.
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
          <span>New to Anna&apos;s? <Link to="/register">Create an account</Link></span>
          <Link to="/admin-login">Admin login</Link>
        </nav>
      </div>
    </main>
  )
}

export default LoginPage
