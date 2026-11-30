import { Link } from 'react-router'

function WelcomePage() {
  return (
    <main>
      <section className="hero" aria-labelledby="welcome-heading">
        <div className="hero-copy">
          <p className="eyebrow">Flooring sales &amp; installation</p>
          <h1 id="welcome-heading">
            A warmer welcome
            <br />
            <span>starts at home.</span>
          </h1>
          <p className="intro">
            Discover flooring you&apos;ll love, with friendly guidance and
            professional installation from start to finish.
          </p>
          <nav className="actions" aria-label="Account options">
            <Link className="button button-primary" to="/login">Log in</Link>
            <Link className="button button-secondary" to="/register">Register</Link>
            <Link className="admin-link" to="/admin-login">Admin login <span aria-hidden="true">→</span></Link>
          </nav>
          <p className="service-note">
            Personal service. Beautiful floors. Done right.
          </p>
        </div>
      </section>
    </main>
  )
}

export default WelcomePage
