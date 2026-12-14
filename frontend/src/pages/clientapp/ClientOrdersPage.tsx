import { Link, useLoaderData } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { clientOrdersLoader, type OrderStatus } from '../../loaders/ordersLoader'
import { getQuoteTotal } from '../../shared/quotePricing'

const currency = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
})

const orderStatusLabels: Record<OrderStatus, string> = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

function formatDate(value: string | null): string {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString() : 'Not set'
}

function ClientOrdersPage() {
  const orders = useLoaderData<typeof clientOrdersLoader>()

  return (
    <WorkspacePage
      eyebrow="Client account"
      title="Your orders"
      description="Track accepted quotes and installation progress."
    >
      {orders.length === 0 ? (
        <p>You don't have any orders yet. An order appears here after you accept a quote.</p>
      ) : (
        <ul className="catalog-grid">
          {orders.map((order) => (
            <li className="catalog-card" key={order.id}>
              <h2>Order #{order.id}</h2>
              <p>
                Status: <strong className={`request-status request-status-${order.status}`}>
                  {orderStatusLabels[order.status]}
                </strong>
              </p>
              <p>Scheduled installation date: {formatDate(order.install_date)}</p>
              <p>Actual installation date: {formatDate(order.actual_install_date)}</p>
              <p>Project completion date: {formatDate(order.completion_date)}</p>
              <p>
                Accepted quote v{order.quote.version_number} final estimated total:{' '}
                {currency.format(getQuoteTotal(order.quote))}
              </p>
              {order.quote.line_items.map((item) => (
                <p key={item.id}>
                  {item.description} ({item.category}): {Number(item.quantity).toFixed(2)} {item.unit}
                  {' '}x {currency.format(Number(item.unit_price))} = {currency.format(Number(item.line_total))}
                </p>
              ))}
              <p>Estimated material cost: {currency.format(Number(order.quote.estimated_material_cost))}</p>
              <p>Estimated labor cost: {currency.format(Number(order.quote.estimated_labor_cost))}</p>
              <p>Total extra costs: {currency.format(Number(order.quote.total_extra_costs))}</p>
              <p>Total discounts: {currency.format(Number(order.quote.total_discounts))}</p>
              <p>Address: {order.address}</p>
              <p>
                <Link to={`/app/requests/${order.request_id}`}>View request and quote history</Link>
              </p>
            </li>
          ))}
        </ul>
      )}
    </WorkspacePage>
  )
}

export default ClientOrdersPage
