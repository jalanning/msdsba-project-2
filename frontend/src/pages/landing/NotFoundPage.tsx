import { Link } from 'react-router'

function NotFoundPage() {
  return (
    <main className="account-area">
      <div className="account-card">
        <p className="eyebrow">Page not found</p>
        <h1>We can&apos;t find that page.</h1>
        <p className="account-intro">
          The page may have moved, or the address may be incorrect.
        </p>
        <Link className="button button-primary" to="/">Back to home</Link>
      </div>
    </main>
  )
}

export default NotFoundPage
