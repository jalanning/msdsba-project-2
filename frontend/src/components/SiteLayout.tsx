import { Link, Outlet, useMatch } from 'react-router'

function SiteHeader() {
  const isCatalogPage = useMatch('/catalog')

  return (
    <header className="site-header">
      <Link className="brand" to="/" aria-label="Anna's Flooring home">
        <span className="brand-mark" aria-hidden="true">A</span>
        <span className="brand-name">
          <strong>Anna&apos;s</strong>
          <span>Flooring</span>
        </span>
      </Link>
      <div className="header-links">
        {!isCatalogPage && (
          <Link className="catalog-link" to="/catalog">Browse catalog <span aria-hidden="true">→</span></Link>
        )}
        <span className="header-note">Floors made for living</span>
      </div>
    </header>
  )
}

function SiteFooter() {
  return (
    <footer className="site-footer">
      <span>Anna&apos;s Flooring Sales &amp; Installation</span>
      <span>Beautiful floors, thoughtfully installed.</span>
    </footer>
  )
}

function SiteLayout() {
  return (
    <div className="welcome">
      <SiteHeader />
      <Outlet />
      <SiteFooter />
    </div>
  )
}

export default SiteLayout
