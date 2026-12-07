import { createBrowserRouter, RouterProvider } from 'react-router'
import './App.css'
import AdminLoginPage from './pages/landing/AdminLoginPage'
import CatalogPage from './pages/landing/CatalogPage'
import LoginPage from './pages/landing/LoginPage'
import NotFoundPage from './pages/landing/NotFoundPage'
import RegisterPage from './pages/landing/RegisterPage'
import WelcomePage from './pages/landing/WelcomePage'
import SiteLayout from './components/SiteLayout'
import { catalogLoader } from './loaders/catalogLoader'
import { requestsLoader } from './loaders/requestsLoader'
import { requireAnna, requireClient } from './loaders/appAuthLoaders'
import ClientLayout from './components/ClientLayout'
import AnnaLayout from './components/AnnaLayout'
import AnnaDashboardPage from './pages/annaapp/AnnaDashboardPage'
import AnnaRequestDetailPage from './pages/annaapp/AnnaRequestDetailPage'
import AnnaRequestsPage from './pages/annaapp/AnnaRequestsPage'
import ClientDashboardPage from './pages/clientapp/ClientDashboardPage'
import NewRequestPage from './pages/clientapp/NewRequestPage'
import RequestDetailPage from './pages/clientapp/RequestDetailPage'

const router = createBrowserRouter([
  {
    path: '/',
    element: <SiteLayout />,
    children: [
      { index: true, element: <WelcomePage /> },
      { path: 'catalog', loader: catalogLoader, element: <CatalogPage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      { path: 'admin-login', element: <AdminLoginPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: 'app',
    loader: requireClient,
    element: <ClientLayout />,
    children: [
      { index: true, element: <ClientDashboardPage /> },
      { path: 'requests/new', loader: catalogLoader, element: <NewRequestPage /> },
      { path: 'requests/:requestId', element: <RequestDetailPage /> },
    ],
  },
  {
    path: 'admin',
    loader: requireAnna,
    element: <AnnaLayout />,
    children: [
      { index: true, element: <AnnaDashboardPage /> },
      { path: 'requests', loader: requestsLoader, element: <AnnaRequestsPage /> },
      { path: 'requests/:requestId', element: <AnnaRequestDetailPage /> },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
