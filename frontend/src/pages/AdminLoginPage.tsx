import { useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'

function AdminLoginPage() {
  const [message, setMessage] = useState('')

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('This form is not connected yet. Your information has not been submitted.')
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
          <button className="button button-primary account-submit" type="submit">
            Log in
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
