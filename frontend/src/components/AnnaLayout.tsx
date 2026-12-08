import WorkspaceLayout from './WorkspaceLayout'

function AnnaLayout() {
  return (
    <WorkspaceLayout
      title="Anna's workspace"
      links={[
        { to: '/admin', label: 'Dashboard' },
        { to: '/admin/requests', label: 'Client requests' },
        { to: '/admin/orders', label: 'Orders' },
      ]}
    />
  )
}

export default AnnaLayout
