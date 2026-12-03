import WorkspaceLayout from './WorkspaceLayout'

function AnnaLayout() {
  return (
    <WorkspaceLayout
      title="Anna's workspace"
      links={[
        { to: '/admin', label: 'Dashboard' },
        { to: '/admin/requests', label: 'Client requests' },
      ]}
    />
  )
}

export default AnnaLayout
