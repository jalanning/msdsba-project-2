import WorkspaceLayout from './WorkspaceLayout'

function AnnaLayout() {
  return (
    <WorkspaceLayout
      title="Anna's workspace"
      links={[
        { to: '/admin', label: 'Dashboard' },
        { to: '/admin/requests', label: 'Client requests' },
        { to: '/admin/orders', label: 'Orders' },
        { to: '/admin/catalog', label: 'Catalog' },
        { to: '/admin/billing', label: 'Billing' },
      ]}
    />
  )
}

export default AnnaLayout
