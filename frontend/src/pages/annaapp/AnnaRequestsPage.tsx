import { useLoaderData } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { requestsLoader } from '../../loaders/requestsLoader'

function AnnaRequestsPage() {
  const requests = useLoaderData<typeof requestsLoader>()

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title="Client requests"
      description="Review project details submitted by your clients."
    >
      {requests.length === 0 ? (
        <p>No client requests yet.</p>
      ) : (
        <ul className="catalog-grid">
          {requests.map((request) => (
            <li className="catalog-card" key={request.id}>
              <h2>{request.first_name} {request.last_name}</h2>
              <p>Budget: ${request.budget.toLocaleString()}</p>
              <p>Address: {request.address}</p>
              <p>
                Installation date:{' '}
                {new Date(request.installation_date).toLocaleDateString()}
              </p>
              {request.notes && <p>Notes: {request.notes}</p>}
            </li>
          ))}
        </ul>
      )}
    </WorkspacePage>
  )
}

export default AnnaRequestsPage
