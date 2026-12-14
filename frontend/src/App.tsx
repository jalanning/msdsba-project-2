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
import { requestDetailLoader } from './loaders/requestDetailLoader'
import { clientRequestsLoader } from './loaders/clientRequestsLoader'
import { clientRequestDetailLoader } from './loaders/clientRequestDetailLoader'
import { adminOrdersLoader, clientOrdersLoader } from './loaders/ordersLoader'
import {
  adminBillLoader,
  adminBillingLoader,
  clientBillLoader,
  clientBillingLoader,
} from './loaders/billingLoader'
import { requireAnna, requireClient } from './loaders/appAuthLoaders'
import ClientLayout from './components/ClientLayout'
import AnnaLayout from './components/AnnaLayout'
import AnnaDashboardPage from './pages/annaapp/AnnaDashboardPage'
import AnnaRequestDetailPage from './pages/annaapp/AnnaRequestDetailPage'
import AnnaRequestsPage from './pages/annaapp/AnnaRequestsPage'
import ClientDashboardPage from './pages/clientapp/ClientDashboardPage'
import ClientOrdersPage from './pages/clientapp/ClientOrdersPage'
import NewRequestPage from './pages/clientapp/NewRequestPage'
import RequestDetailPage from './pages/clientapp/RequestDetailPage'
import AnnaOrdersPage from './pages/annaapp/AnnaOrdersPage'
import AnnaBillingPage from './pages/annaapp/AnnaBillingPage'
import ClientBillingPage from './pages/clientapp/ClientBillingPage'
import AnnaBillDetailPage from './pages/annaapp/AnnaBillDetailPage'
import AnnaBillIssuePage from './pages/annaapp/AnnaBillIssuePage'
import ClientBillDetailPage from './pages/clientapp/ClientBillDetailPage'
import AnnaCatalogPage from './pages/annaapp/AnnaCatalogPage'
import { adminCatalogLoader } from './loaders/catalogLoader'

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
      { index: true, loader: clientRequestsLoader, element: <ClientDashboardPage /> },
      { path: 'orders', loader: clientOrdersLoader, element: <ClientOrdersPage /> },
      { path: 'billing', loader: clientBillingLoader, element: <ClientBillingPage /> },
      { path: 'billing/:billId', loader: clientBillLoader, element: <ClientBillDetailPage /> },
      { path: 'requests/new', loader: catalogLoader, element: <NewRequestPage /> },
      { path: 'requests/:requestId', loader: clientRequestDetailLoader, element: <RequestDetailPage /> },
    ],
  },
  {
    path: 'admin',
    loader: requireAnna,
    element: <AnnaLayout />,
    children: [
      { index: true, element: <AnnaDashboardPage /> },
      { path: 'requests', loader: requestsLoader, element: <AnnaRequestsPage /> },
      { path: 'orders', loader: adminOrdersLoader, element: <AnnaOrdersPage /> },
      { path: 'catalog', loader: adminCatalogLoader, element: <AnnaCatalogPage /> },
      { path: 'billing', loader: adminBillingLoader, element: <AnnaBillingPage /> },
      { path: 'billing/:billId', loader: adminBillLoader, element: <AnnaBillDetailPage /> },
      { path: 'billing/orders/:orderId', loader: adminBillingLoader, element: <AnnaBillIssuePage /> },
      { path: 'requests/:requestId', loader: requestDetailLoader, element: <AnnaRequestDetailPage /> },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
