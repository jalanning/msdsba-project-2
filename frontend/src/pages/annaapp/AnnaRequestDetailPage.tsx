import { useParams } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'

function AnnaRequestDetailPage() {
  const { requestId } = useParams()

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title="Review request"
      description={`Details and response tools for request ${requestId ?? ''} will appear here.`}
    />
  )
}

export default AnnaRequestDetailPage
