import { Suspense, useState, useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import { useEscape } from '../hooks/useEscape'
import { useWorkspace } from '../contexts/WorkspaceContext'
import { useSync } from '../hooks/useSync'
import { tx } from '../lib/i18n'
import { simplePath } from '../lib/workspace'
import Setup from '../pages/Setup'
import Sidebar from './Sidebar'
import SimpleNav from './SimpleNav'
import Header from './Header'
import Spinner from './Spinner'
import ErrorBoundary from './ErrorBoundary'

function NoData() {
  return <p className="text-center text-gray-500 py-16">{tx('Connect to the internet once to load your data on this device.')}</p>
}

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const { ready, offline } = useSync()
  const { isRTL } = useLanguage()
  const { pathname } = useLocation()
  const { workspace, simple } = useWorkspace()

  useEffect(() => { setMobileOpen(false) }, [pathname])
  useEscape(mobileOpen, () => setMobileOpen(false))

  // On the root element, so dialogs get the larger text too.
  useEffect(() => {
    document.documentElement.classList.toggle('simple', simple)
    return () => document.documentElement.classList.remove('simple')
  }, [simple])

  if (!workspace) return <Setup />

  const page = (
    <ErrorBoundary key={pathname}>
      <Suspense fallback={<Spinner />}>
        {ready ? <Outlet /> : offline ? <NoData /> : <Spinner />}
      </Suspense>
    </ErrorBoundary>
  )

  if (simple) {
    const elsewhere = simplePath(pathname, workspace.size)
    if (elsewhere) return <Navigate to={elsewhere} replace />
    return (
      <div className="min-h-screen bg-gray-50">
        <Header simple />
        <SimpleNav />
        <main className="p-3 sm:p-5 max-w-3xl mx-auto pb-[calc(6rem+var(--safe-bottom,0px))] sm:pb-8">{page}</main>
      </div>
    )
  }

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
          {page}
        </main>
      </div>
    </div>
  )
}
