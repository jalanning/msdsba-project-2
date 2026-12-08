import { Link, useLoaderData } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { clientRequestsLoader, type ClientRequestStatus } from '../../loaders/clientRequestsLoader'
import { getMaterialWasteCost, getQuoteTotal } from '../../shared/quotePricing'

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

  return (
    <WorkspacePage
      eyebrow="Client account"
      title="Your flooring requests"
      description="Your requests and updates will appear here."
    >
      <p><Link className="button button-primary" to="/app/requests/new">Request work</Link></p>
      <p><Link className="button button-secondary" to="/app/orders">View your orders</Link></p>
      {requests.length === 0 ? (
        <p>You haven't submitted any requests yet.</p>
      ) : (
        <ul className="catalog-grid">
          {requests.map((request) => (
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
                    Quote v{request.quote.version_number} estimated material quantity:
                    {' '}{request.quote.material_quantity_sqft === null
                      ? 'Not recorded'
                      : `${Number(request.quote.material_quantity_sqft).toFixed(2)} sq. ft.`}
                  </p>
                  <p>
                    Quote v{request.quote.version_number} material waste
                    {' '}({Number(request.quote.material_waste_percentage).toFixed(2)}%): $
                    {getMaterialWasteCost(request.quote).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p>
                    Quote v{request.quote.version_number} removal:
                    {' '}{Number(request.quote.removal_quantity_sqft).toFixed(2)} sq. ft.
                    {' '}(${Number(request.quote.removal_cost).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })})
                  </p>
                  <p>
                    Proposed installation date:{' '}
                    {request.quote.installation_date
                      ? new Date(`${request.quote.installation_date}T00:00:00`).toLocaleDateString()
                      : 'Not specified'}
                  </p>
                  {Number(request.quote.misc_cost) !== 0 && (
                    <p>Miscellaneous/add-on amount: {currency.format(Number(request.quote.misc_cost))}</p>
                  )}
                  {request.quote.line_items.map((item) => (
                    <p key={item.id}>{item.note || 'Unlabeled item'}: {currency.format(Number(item.price))}</p>
                  ))}
                  <p>
                    Quote v{request.quote.version_number} total: {currency.format(getQuoteTotal(request.quote))}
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
