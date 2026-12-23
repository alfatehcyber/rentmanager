import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard, Building2, DoorOpen, Users, FileText,
  CreditCard, Zap, BarChart3, Settings, LogOut, ChevronLeft,
  ChevronRight, Home, Search, Shield, Banknote, Receipt
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useSync } from '../hooks/useSync'
import { tx } from '../lib/i18n'
import LogoutDialog from './LogoutDialog'

const navItems = [
  { to: '/', icon: LayoutDashboard, key: 'nav.dashboard' },
  { to: '/buildings', icon: Building2, key: 'nav.buildings' },
  { to: '/apartments', icon: Home, key: 'nav.apartments' },
  { to: '/rooms', icon: DoorOpen, key: 'nav.rooms' },
  { to: '/tenants', icon: Users, key: 'nav.tenants' },
  { to: '/contracts', icon: FileText, key: 'nav.contracts' },
  { to: '/payments', icon: CreditCard, key: 'nav.payments' },
  { to: '/invoices', icon: Receipt, key: 'nav.invoices' },
  { to: '/deposits', icon: Banknote, key: 'nav.deposits' },
  { to: '/utilities', icon: Zap, key: 'nav.utilities' },
  { to: '/reports', icon: BarChart3, key: 'nav.reports' },
  { to: '/search', icon: Search, key: 'nav.search' },
  { to: '/settings', icon: Settings, key: 'nav.settings' },
]

const adminItem = { to: '/admin', icon: Shield, key: 'nav.admin' }

export default function Sidebar({ collapsed, setCollapsed }) {
  const { logout, isSuperAdmin } = useAuth()
  const { t, isRTL } = useLanguage()
  const { pending, failed } = useSync()
  const [confirming, setConfirming] = useState(false)

  const ChevronIcon = isRTL ? ChevronRight : ChevronLeft

  return (
    <aside
      className={`fixed top-0 h-full pt-(--safe-top) pb-(--safe-bottom) bg-slate-800 text-white transition-all duration-300 z-40 flex flex-col ${collapsed ? 'w-16' : 'w-64'}`}
      style={{ [isRTL ? 'right' : 'left']: 0 }}
    >
      <div className="flex items-center justify-between p-4 border-b border-slate-700">
        {!collapsed && <p className="text-lg font-bold text-blue-400">{t('app.name')}</p>}
        <button onClick={() => setCollapsed(!collapsed)} aria-label={tx('Toggle menu')} className="p-1 hover:bg-slate-700 rounded">
          <ChevronIcon className={`h-5 w-5 transition-transform ${collapsed ? (isRTL ? '-rotate-180' : 'rotate-180') : ''}`} />
        </button>
      </div>

      <nav className="flex-1 py-4 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-4 py-2.5 mx-2 rounded-lg transition-colors ${
                isActive ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-700 hover:text-white'
              } ${collapsed ? 'justify-center px-2' : ''}`
            }
            title={collapsed ? t(item.key) : undefined}
          >
            <item.icon className="h-5 w-5 shrink-0" />
            {!collapsed && <span className="text-sm">{t(item.key)}</span>}
          </NavLink>
        ))}

        {isSuperAdmin && (
          <>
            {!collapsed && <div className="border-t border-slate-700 my-2 mx-4" />}
            <NavLink
              to={adminItem.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-2.5 mx-2 rounded-lg transition-colors ${
                  isActive ? 'bg-red-600 text-white' : 'text-red-400 hover:bg-slate-700 hover:text-red-300'
                } ${collapsed ? 'justify-center px-2' : ''}`
              }
              title={collapsed ? t('nav.admin') : undefined}
            >
              <adminItem.icon className="h-5 w-5 shrink-0" />
              {!collapsed && <span className="text-sm font-medium">{t('nav.admin')}</span>}
            </NavLink>
          </>
        )}
      </nav>

      <div className="border-t border-slate-700 p-2">
        <button
          onClick={() => (pending.length + failed.length ? setConfirming(true) : logout())}
          className={`flex items-center gap-3 px-4 py-2.5 w-full rounded-lg text-slate-300 hover:bg-red-600 hover:text-white transition-colors ${collapsed ? 'justify-center px-2' : ''}`}
          title={collapsed ? t('nav.logout') : undefined}
        >
          <LogOut className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="text-sm">{t('nav.logout')}</span>}
        </button>
        <LogoutDialog isOpen={confirming} onClose={() => setConfirming(false)} />
      </div>
    </aside>
  )
}
