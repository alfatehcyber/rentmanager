import { NavLink } from 'react-router-dom'
import { BarChart3, DoorOpen, Home, Settings, Shield, Zap } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useWorkspace } from '../contexts/WorkspaceContext'
import { tx } from '../lib/i18n'
import { simplePages } from '../lib/workspace'

const ITEMS = {
  '/': ['Home', Home],
  '/rooms': ['Rooms', DoorOpen],
  '/utilities': ['Bills', Zap],
  '/reports': ['Reports', BarChart3],
  '/settings': ['Settings', Settings],
  '/admin': ['Admin', Shield]
}

// Large buttons at the bottom of a phone, under the header on wider screens.
export default function SimpleNav() {
  const { isSuperAdmin } = useAuth()
  const { workspace } = useWorkspace()
  const pages = [...simplePages(workspace.size), ...(isSuperAdmin ? ['/admin'] : [])]
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-gray-200 pb-[var(--safe-bottom,0px)] sm:static sm:border-t-0 sm:border-b sm:pb-0 no-print">
      <div className="flex max-w-3xl mx-auto">
        {pages.map(to => {
          const [label, Icon] = ITEMS[to]
          return (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
              `flex-1 min-w-0 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2.5 sm:py-3.5 text-xs sm:text-sm font-medium transition-colors ${isActive ? 'text-blue-600 bg-blue-50' : 'text-gray-600 hover:bg-gray-50'}`}>
              <Icon className="h-6 w-6 sm:h-5 sm:w-5 shrink-0" />
              <span className="truncate max-w-full">{tx(label)}</span>
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}
