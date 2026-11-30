import { useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'

function RegisterPage() {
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
        <h1 id="account-heading">Create your account</h1>
        <p className="account-intro">
          Register to get started with your flooring project.
        </p>

        <form className="account-form" onSubmit={handleSubmit}>
          <label>
            First name
            <input autoComplete="given-name" name="firstName" required />
          </label>
          <label>
            Last name
            <input autoComplete="family-name" name="lastName" required />
          </label>
          <label>
            Address
            <input autoComplete="street-address" name="address" required />
          </label>
          <label>
            Phone number
            <input autoComplete="tel" name="phone" required type="tel" />
          </label>
          <label>
            Email address
            <input autoComplete="email" name="email" required type="email" />
          </label>
          <label>
            Card number
            <input
              autoComplete="cc-number"
              inputMode="numeric"
              name="cardNumber"
              required
              type="text"
            />
          </label>
          <label>
            Expiration date
            <input
              autoComplete="cc-exp"
              inputMode="numeric"
              name="cardExpiration"
              placeholder="MM/YY"
              required
              type="text"
            />
          </label>
          <label>
            Security code
            <input
              autoComplete="cc-csc"
              inputMode="numeric"
              name="cardSecurityCode"
              required
              type="text"
            />
          </label>
          <label>
            Password
            <input
              autoComplete="new-password"
              minLength={8}
              name="password"
              required
              type="password"
            />
          </label>
          <label>
            Confirm password
            <input
              autoComplete="new-password"
              minLength={8}
              name="password-confirmation"
              required
              type="password"
            />
          </label>
          <button className="button button-primary account-submit" type="submit">
            Create account
          </button>
          <p className="form-message" aria-live="polite">{message}</p>
        </form>

        <nav className="account-links" aria-label="Other account options">
          <span>Already registered? <Link to="/login">Log in</Link></span>
          <Link to="/admin-login">Admin login</Link>
        </nav>
      </div>
    </main>
  )
}

export default RegisterPage
