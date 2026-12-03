import { useParams } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'

function RequestDetailPage() {
  const { requestId } = useParams()

  return (
    <WorkspacePage
      eyebrow="Client account"
      title="Request details"
      description={`Details for request ${requestId ?? ''} will appear here.`}
    />
  )
}

export default RequestDetailPage
