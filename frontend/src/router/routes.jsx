import { lazy } from 'react';
import { Navigate } from 'react-router-dom';

const Logout = lazy(() => import('@/pages/Logout.jsx'));
const NotFound = lazy(() => import('@/pages/NotFound.jsx'));

const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Customer = lazy(() => import('@/pages/Customer'));
const Invoice = lazy(() => import('@/pages/Invoice'));
const InvoiceCreate = lazy(() => import('@/pages/Invoice/InvoiceCreate'));
const InvoiceRead = lazy(() => import('@/pages/Invoice/InvoiceRead'));
const InvoiceUpdate = lazy(() => import('@/pages/Invoice/InvoiceUpdate'));
const InvoiceRecordPayment = lazy(() => import('@/pages/Invoice/InvoiceRecordPayment'));

const Quote = lazy(() => import('@/pages/Quote/index'));
const QuoteCreate = lazy(() => import('@/pages/Quote/QuoteCreate'));
const QuoteRead = lazy(() => import('@/pages/Quote/QuoteRead'));
const QuoteUpdate = lazy(() => import('@/pages/Quote/QuoteUpdate'));

const SalesOrder = lazy(() => import('@/pages/SalesOrder'));
const Delivery = lazy(() => import('@/pages/Delivery'));
const SalesReturn = lazy(() => import('@/pages/SalesReturn'));
const StockMovement = lazy(() => import('@/pages/StockMovement'));
const MasterData = lazy(() => import('@/pages/MasterData'));
const AuditLog = lazy(() => import('@/pages/AuditLog'));
const Reconciliation = lazy(() => import('@/pages/Reconciliation'));

const Payment = lazy(() => import('@/pages/Payment/index'));
const PaymentRead = lazy(() => import('@/pages/Payment/PaymentRead'));
const PaymentUpdate = lazy(() => import('@/pages/Payment/PaymentUpdate'));

const Settings = lazy(() => import('@/pages/Settings/Settings'));
const PaymentMode = lazy(() => import('@/pages/PaymentMode'));
const Taxes = lazy(() => import('@/pages/Taxes'));

const Profile = lazy(() => import('@/pages/Profile'));
const About = lazy(() => import('@/pages/About'));
const NddMasterStock = lazy(() => import('@/pages/NddMasterStock'));

let routes = {
  expense: [],
  default: [
    { path: '/login', element: <Navigate to="/" /> },
    { path: '/logout', element: <Logout /> },
    { path: '/about', element: <About /> },
    { path: '/', element: <Dashboard /> },
    { path: '/customer', element: <Customer /> },

    { path: '/master-data', element: <MasterData /> },
    { path: '/stock-movement', element: <StockMovement /> },
    { path: '/ndd/warehouse-stock', element: <NddMasterStock defaultTab="warehouse-stock" /> },
    { path: '/ndd/master-data', element: <NddMasterStock defaultTab="product-supplier" /> },

    { path: '/quote', element: <Quote /> },
    { path: '/quote/create', element: <QuoteCreate /> },
    { path: '/quote/read/:id', element: <QuoteRead /> },
    { path: '/quote/update/:id', element: <QuoteUpdate /> },

    { path: '/salesorder', element: <SalesOrder /> },
    { path: '/delivery', element: <Delivery /> },
    { path: '/salesreturn', element: <SalesReturn /> },

    { path: '/invoice', element: <Invoice /> },
    { path: '/invoice/create', element: <InvoiceCreate /> },
    { path: '/invoice/read/:id', element: <InvoiceRead /> },
    { path: '/invoice/update/:id', element: <InvoiceUpdate /> },
    { path: '/invoice/pay/:id', element: <InvoiceRecordPayment /> },

    { path: '/payment', element: <Payment /> },
    { path: '/payment/read/:id', element: <PaymentRead /> },
    { path: '/payment/update/:id', element: <PaymentUpdate /> },
    { path: '/payment/mode', element: <PaymentMode /> },
    { path: '/payment-mode', element: <PaymentMode /> },
    { path: '/taxes', element: <Taxes /> },

    { path: '/reconciliation', element: <Reconciliation /> },
    { path: '/auditlog', element: <AuditLog /> },

    { path: '/settings', element: <Settings /> },
    { path: '/settings/edit/:settingsKey', element: <Settings /> },
    { path: '/profile', element: <Profile /> },
    { path: '*', element: <NotFound /> },
  ],
};

export default routes;
