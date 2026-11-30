import { useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'

function LoginPage() {
  const [message, setMessage] = useState('')

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('This form is not connected yet. Your information has not been submitted.')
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
              minLength={8}
              name="password"
              required
              type="password"
            />
          </label>
          <button className="button button-primary account-submit" type="submit">
            Log in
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
