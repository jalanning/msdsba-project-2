import { Link } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'

function AnnaDashboardPage() {
  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title="Welcome, Anna"
      description="Your work queue and recent activity will appear here."
    >
      <p><Link className="button button-primary" to="/admin/requests">View client requests</Link></p>
    </WorkspacePage>
  )
}

export default AnnaDashboardPage
