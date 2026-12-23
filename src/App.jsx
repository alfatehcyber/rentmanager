import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './contexts/AuthContext'
import { LanguageProvider } from './contexts/LanguageContext'
import { isConfigured } from './lib/supabase'
import ErrorBoundary from './components/ErrorBoundary'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import Login from './pages/Login'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Buildings = lazy(() => import('./pages/Buildings'))
const Apartments = lazy(() => import('./pages/Apartments'))
const Rooms = lazy(() => import('./pages/Rooms'))
const Tenants = lazy(() => import('./pages/Tenants'))
const Contracts = lazy(() => import('./pages/Contracts'))
const Payments = lazy(() => import('./pages/Payments'))
const Invoices = lazy(() => import('./pages/Invoices'))
const Deposits = lazy(() => import('./pages/Deposits'))
const Utilities = lazy(() => import('./pages/Utilities'))
const Reports = lazy(() => import('./pages/Reports'))
const Settings = lazy(() => import('./pages/Settings'))
const Search = lazy(() => import('./pages/Search'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))

const toastOptions = {
  duration: 3000,
  style: { borderRadius: '10px', background: '#1e293b', color: '#fff', fontSize: '14px' },
  success: { iconTheme: { primary: '#22c55e', secondary: '#fff' } },
  error: { iconTheme: { primary: '#ef4444', secondary: '#fff' } }
}

export default function App() {
  if (!isConfigured) {
    return (
      <main className="p-8 max-w-xl mx-auto" dir="ltr">
        <h1 className="text-xl font-bold mb-2">RentManager is not configured</h1>
        <p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see <code>.env.example</code>), then rebuild.</p>
      </main>
    )
  }

  return (
    <ErrorBoundary>
      <LanguageProvider>
        <AuthProvider>
          <BrowserRouter>
            <Toaster position="bottom-center" containerStyle={{ bottom: 'calc(16px + var(--safe-bottom))' }} toastOptions={toastOptions} />
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/reset-password" element={<Suspense fallback={null}><ResetPassword /></Suspense>} />
              <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
                <Route index element={<Dashboard />} />
                <Route path="buildings" element={<Buildings />} />
                <Route path="apartments" element={<Apartments />} />
                <Route path="rooms" element={<Rooms />} />
                <Route path="tenants" element={<Tenants />} />
                <Route path="contracts" element={<Contracts />} />
                <Route path="payments" element={<Payments />} />
                <Route path="invoices" element={<Invoices />} />
                <Route path="deposits" element={<Deposits />} />
                <Route path="utilities" element={<Utilities />} />
                <Route path="reports" element={<Reports />} />
                <Route path="settings" element={<Settings />} />
                <Route path="search" element={<Search />} />
                <Route path="admin" element={<ProtectedRoute superAdminOnly><AdminDashboard /></ProtectedRoute>} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </LanguageProvider>
    </ErrorBoundary>
  )
}
