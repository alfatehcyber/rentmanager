import { useState, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import Sidebar from './Sidebar'
import Header from './Header'

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024)
  const { isRTL } = useLanguage()
  const location = useLocation()

  useEffect(() => { setMobileOpen(false) }, [location.pathname])

  useEffect(() => {
    function handleResize() { setIsDesktop(window.innerWidth >= 1024) }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const mobileTranslate = isRTL ? 'translate-x-full' : '-translate-x-full'
  const mobileSide = isRTL ? 'right-0' : 'left-0'

  const mainMargin = isDesktop
    ? { [isRTL ? 'marginRight' : 'marginLeft']: collapsed ? '4rem' : '16rem' }
    : {}

  return (
    <div className="min-h-screen bg-gray-50">
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-30" onClick={() => setMobileOpen(false)} />
      )}

      <div className={`fixed inset-y-0 ${mobileSide} z-40 lg:hidden transform transition-transform ${mobileOpen ? 'translate-x-0' : mobileTranslate}`}>
        <Sidebar collapsed={false} setCollapsed={() => setMobileOpen(false)} />
      </div>

      <div className="hidden lg:block">
        <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
      </div>

      <div className="transition-all duration-300 flex flex-col min-h-screen" style={mainMargin}>
        <Header onMenuClick={() => setMobileOpen(true)} />
        <main className="p-3 sm:p-4 lg:p-5 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
