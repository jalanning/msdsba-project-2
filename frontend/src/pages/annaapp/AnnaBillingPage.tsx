import { Link, useLoaderData } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { adminBillingLoader, type Bill } from '../../loaders/billingLoader'

const currency = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
})

const billStatusLabels: Record<Bill['status'], string> = {
  issued: 'Issued',
  disputed: 'Under dispute',
  paid: 'Paid',
  superseded: 'Revised',
}

function formatDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString()
}

function AnnaBillingPage() {
  const {orders, bills} = useLoaderData<typeof adminBillingLoader>()
  const existingOrderIds = new Set(bills.map(bill => bill.order_id))
  const billableOrders = orders.filter(order => order.status === 'completed' && !existingOrderIds.has(order.id))

  return (
    <WorkspacePage
      eyebrow="Anna's workspace"
      title="Billing"
      description="Review completed orders, issue bills, and open each bill for revisions."
    >
      <h2>Completed orders awaiting a bill</h2>
      {billableOrders.length === 0 ? (
        <p>There are no completed orders awaiting a bill.</p>
      ) : (
        <ul className="catalog-grid">
          {billableOrders.map(order => (
            <li className="catalog-card" key={order.id}>
              <h3>Order #{order.id}</h3>
              <p>Client: {order.first_name} {order.last_name}</p>
              <p>Address: {order.address}</p>
              <p>Completion date: {order.completion_date ? formatDate(order.completion_date) : 'Not set'}</p>
              <p><Link to={`/admin/billing/orders/${order.id}`}>Review and issue bill</Link></p>
            </li>
          ))}
        </ul>
      )}

      <h2>Bill history</h2>
      {bills.length === 0 ? (
        <p>No bills have been issued.</p>
      ) : (
        <ul className="catalog-grid">
          {bills.map(bill => (
            <li className="catalog-card" key={bill.id}>
              <h3>
                <Link to={`/admin/billing/${bill.id}`}>
                  Bill #{bill.id} · Order #{bill.order_id} · Version {bill.version_number}
                </Link>
              </h3>
              <p>Client: {bill.first_name} {bill.last_name}</p>
              <p>Status: {bill.is_overdue ? `Overdue · ${billStatusLabels[bill.status]}` : billStatusLabels[bill.status]}</p>
              <p>Amount: {currency.format(Number(bill.total))}</p>
            </li>
          ))}
        </ul>
      )}
    </WorkspacePage>
  )
}

export default AnnaBillingPage
