import type { ReactNode } from 'react'

type WorkspacePageProps = {
  eyebrow: string
  title: string
  description: string
  children?: ReactNode
}

function WorkspacePage({ eyebrow, title, description, children }: WorkspacePageProps) {
  return (
    <main className="catalog-page">
      <section className="catalog-heading">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="intro">{description}</p>
        {children}
      </section>
    </main>
  )
}

export default WorkspacePage
