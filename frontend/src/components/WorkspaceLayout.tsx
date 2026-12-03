import { Link, Outlet } from 'react-router'

type WorkspaceLayoutProps = {
  title: string
  links: { to: string; label: string }[]
}

function WorkspaceLayout({ title, links }: WorkspaceLayoutProps) {
  return (
    <div className="welcome">
      <header className="site-header">
        <Link className="brand" to="/" aria-label="Anna's Flooring home">
          <span className="brand-mark" aria-hidden="true">A</span>
          <span className="brand-name">
            <strong>Anna&apos;s</strong>
            <span>Flooring</span>
          </span>
        </Link>
        <nav className="header-links" aria-label={`${title} navigation`}>
          {links.map(({ to, label }) => (
            <Link className="catalog-link" key={to} to={to}>{label}</Link>
          ))}
        </nav>
      </header>
      <Outlet />
      <footer className="site-footer">
        <span>{title}</span>
        <Link className="catalog-link" to="/">Back to Anna&apos;s Flooring</Link>
      </footer>
    </div>
  )
}

export default WorkspaceLayout
