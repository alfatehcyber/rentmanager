import { Suspense, useState, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useEscape } from '../hooks/useEscape'
import { syncRentalStatus } from '../lib/workflow'
import Sidebar from './Sidebar'
import Header from './Header'
import Spinner from './Spinner'
import ErrorBoundary from './ErrorBoundary'

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const { user } = useAuth()
  const { isRTL } = useLanguage()
  const { pathname } = useLocation()

  useEffect(() => { setMobileOpen(false) }, [pathname])
  useEscape(mobileOpen, () => setMobileOpen(false))

  // Mark overdue rent and expire finished contracts before any page reads them.
  useEffect(() => {
    syncRentalStatus()
      .catch(err => console.error('Status sync failed', err))
      .finally(() => {
        setReady(true)
        window.dispatchEvent(new Event('rentmanager:notifications'))
      })
  }, [user.id])

  const hidden = isRTL ? 'translate-x-full' : '-translate-x-full'

  return (
    <div className="min-h-screen bg-gray-50">
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      <div inert={!mobileOpen} className={`fixed inset-y-0 start-0 w-64 z-50 lg:hidden transition-transform ${mobileOpen ? 'translate-x-0' : hidden}`}>
        <Sidebar collapsed={false} setCollapsed={() => setMobileOpen(false)} />
      </div>

      <div className="hidden lg:block">
        <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
      </div>

      <div className={`transition-all duration-300 flex flex-col min-h-screen pb-(--safe-bottom) ${collapsed ? 'lg:ms-16' : 'lg:ms-64'}`}>
        <Header onMenuClick={() => setMobileOpen(true)} />
        <main className="p-3 sm:p-4 lg:p-5 flex-1 min-w-0">
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<Spinner />}>
              {ready ? <Outlet /> : <Spinner />}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}
