import { Link, useLoaderData } from 'react-router'
import WorkspacePage from '../../components/WorkspacePage'
import { clientBillingLoader, type Bill } from '../../loaders/billingLoader'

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

function ClientBillingPage() {
  const bills = useLoaderData<typeof clientBillingLoader>()

  return (
    <WorkspacePage
      eyebrow="Client account"
      title="Bills and payments"
      description="Open an individual bill to review, dispute, or pay it."
    >
      {bills.length === 0 ? (
        <p>You do not have a bill yet. Anna can issue one after your order is completed.</p>
      ) : (
        <ul className="catalog-grid">
          {bills.map(bill => (
            <li className="catalog-card" key={bill.id}>
              <h2>
                <Link to={`/app/billing/${bill.id}`}>
                  Bill #{bill.id} · Order #{bill.order_id} · Version {bill.version_number}
                </Link>
              </h2>
              <p>
                Status: {bill.is_overdue ? `Overdue · ${billStatusLabels[bill.status]}` : billStatusLabels[bill.status]}
              </p>
              <p>Amount: {currency.format(Number(bill.total))}</p>
              <p>Due: {bill.due_date}</p>
            </li>
          ))}
        </ul>
      )}
    </WorkspacePage>
  )
}

export default ClientBillingPage
