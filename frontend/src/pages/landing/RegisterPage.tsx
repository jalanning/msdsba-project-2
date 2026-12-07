import { useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'

function RegisterPage() {
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const form = event.currentTarget
    const formData = new FormData(form)
    const password = String(formData.get('password') ?? '')
    if (password !== formData.get('password-confirmation')) {
      setMessage('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      const response = await fetch('http://localhost:5050/api/register/user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: formData.get('email'),
          password,
          firstname: formData.get('firstName'),
          lastname: formData.get('lastName'),
          credit_card_number: formData.get('cardNumber'),
          phone_number: formData.get('phone'),
          address: formData.get('address'),
        }),
      })

      if (!response.ok) {
        throw new Error('Registration failed.')
      }

      setMessage('Your account has been created.')
      form.reset()
    } catch {
      setMessage('Unable to create your account. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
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
            Password
            <input
              autoComplete="new-password"
              minLength={3}
              name="password"
              required
              type="password"
            />
          </label>
          <label>
            Confirm password
            <input
              autoComplete="new-password"
              minLength={3}
              name="password-confirmation"
              required
              type="password"
            />
          </label>
          <button className="button button-primary account-submit" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Creating account…' : 'Create account'}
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
