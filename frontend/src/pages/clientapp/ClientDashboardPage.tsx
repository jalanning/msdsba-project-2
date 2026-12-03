import { Link } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'

function ClientDashboardPage() {
  return (
    <WorkspacePage
      eyebrow="Client account"
      title="Your flooring requests"
      description="Your requests and updates will appear here."
    >
      <p><Link className="button button-primary" to="/app/requests/new">Request work</Link></p>
    </WorkspacePage>
  )
}

export default ClientDashboardPage
