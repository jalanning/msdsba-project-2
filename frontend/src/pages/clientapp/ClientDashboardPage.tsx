import { Link, useLoaderData } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { clientRequestsLoader, type ClientRequestStatus } from '../../loaders/clientRequestsLoader'
import { getQuoteTotal } from '../../shared/quotePricing'

const currency = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
})

const requestStatusLabels: Record<ClientRequestStatus, string> = {
  pending: 'Pending review',
  rejected: 'Rejected',
  awaiting_client: 'Your response needed',
  awaiting_anna: 'Anna is reviewing your counter',
  accepted: 'Accepted',
  declined: 'Declined',
}

function ClientDashboardPage() {
  const requests = useLoaderData<typeof clientRequestsLoader>()
  const activeRequests = requests.filter((request) => request.status !== 'accepted')

  return (
    <WorkspacePage
      eyebrow="Client account"
      title="Your flooring requests"
      description="Your requests and updates will appear here."
    >
      <p><Link className="button button-primary" to="/app/requests/new">Request work</Link></p>
      <p><Link className="button button-secondary" to="/app/orders">View your orders</Link></p>
      {activeRequests.length === 0 ? (
        <p>
          {requests.length === 0
            ? "You haven't submitted any requests yet."
            : 'All submitted requests have been accepted. View your orders for their details.'}
        </p>
      ) : (
        <ul className="catalog-grid">
          {activeRequests.map((request) => (
            <li className="catalog-card" key={request.id}>
              <h2><Link to={`/app/requests/${request.id}`}>Request #{request.id}</Link></h2>
              <p>
                Status: <strong className={`request-status request-status-${request.status}`}>
                  {requestStatusLabels[request.status]}
                </strong>
              </p>
              <p>Budget: ${Number(request.budget).toLocaleString()}</p>
              <p>Address: {request.address}</p>
              <p>
                Installation date:{' '}
                {request.installation_date
                  ? new Date(`${request.installation_date}T00:00:00`).toLocaleDateString()
                  : 'Not specified'}
              </p>
              {request.rejection && <p>Reason: {request.rejection.reason}</p>}
              {request.quote && (
                <>
                  <p>
                    Proposed installation date:{' '}
                    {request.quote.installation_date
                      ? new Date(`${request.quote.installation_date}T00:00:00`).toLocaleDateString()
                      : 'Not specified'}
                  </p>
                  {request.quote.line_items.map((item) => (
                    <p key={item.id}>
                      {item.description} ({item.category}): {Number(item.quantity).toFixed(2)} {item.unit}
                      {' '}x {currency.format(Number(item.unit_price))} = {currency.format(Number(item.line_total))}
                    </p>
                  ))}
                  <p>Estimated material cost: {currency.format(Number(request.quote.estimated_material_cost))}</p>
                  <p>Estimated labor cost: {currency.format(Number(request.quote.estimated_labor_cost))}</p>
                  <p>Total extra costs: {currency.format(Number(request.quote.total_extra_costs))}</p>
                  <p>Total discounts: {currency.format(Number(request.quote.total_discounts))}</p>
                  <p>
                    Quote v{request.quote.version_number} final estimated total:{' '}
                    {currency.format(getQuoteTotal(request.quote))}
                  </p>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </WorkspacePage>
  )
}

export default ClientDashboardPage
