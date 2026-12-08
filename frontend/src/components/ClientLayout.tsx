import WorkspaceLayout from './WorkspaceLayout'

function ClientLayout() {
  return (
    <WorkspaceLayout
      title="Client account"
      links={[
        { to: '/app', label: 'Dashboard' },
        { to: '/app/orders', label: 'Orders' },
        { to: '/app/requests/new', label: 'Request work' },
      ]}
    />
  )
}

export default ClientLayout
