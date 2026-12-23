import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Menu, Globe } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useSync } from '../hooks/useSync'
import { searchAll } from '../lib/search'
import { tx } from '../lib/i18n'
import { accountLabel } from '../lib/roles'
import { statusLabel } from './StatusBadge'
import NotificationsPanel from './NotificationsPanel'
import SyncStatus from './SyncStatus'

function quickSearch(tables, text) {
  if (text.trim().length < 2) return []
  const { tenants, rooms, buildings } = searchAll(tables, text, 5)
  return [
    ...tenants.map(t => ({ ...t, type: 'tenant', route: '/tenants' })),
    ...rooms.map(r => ({ ...r, display: tx('Room {room} (Apt #{apartment})', { room: r.room_number, apartment: r.apartment?.apartment_number }), type: 'room', route: '/rooms' })),
    ...buildings.map(b => ({ ...b, display: b.name, type: 'building', route: '/buildings' }))
  ]
}

export default function Header({ onMenuClick, simple = false }) {
  const { profile } = useAuth()
  const { tables } = useSync()
  const { lang, toggleLang, t } = useLanguage()
  const navigate = useNavigate()
  const [searchQuery, setSearchQuery] = useState('')
  const [showResults, setShowResults] = useState(false)
  const searchResults = useMemo(() => quickSearch(tables, searchQuery), [tables, searchQuery])

  function handleResultClick(result) {
    navigate(result.route)
    setSearchQuery('')
    setShowResults(false)
  }

  return (
    <header className="h-14 sm:h-16 bg-white border-b border-gray-200 flex items-center justify-between px-3 sm:px-6 sticky top-(--safe-top) z-30">
      <div className="flex items-center gap-2 sm:gap-4">
        {simple ? <p className="font-bold text-blue-600">{t('app.name')}</p> : <button onClick={onMenuClick} aria-label={tx('Open menu')} className="lg:hidden p-2 hover:bg-gray-100 rounded-lg">
          <Menu className="h-5 w-5" />
        </button>}
        {!simple && <div className="hidden md:flex items-center bg-gray-100 rounded-lg px-3 py-2 relative">
          <Search className="h-4 w-4 text-gray-400 me-2 shrink-0" />
          <input
            type="search"
            aria-label={t('common.search')}
            placeholder={t('common.search')}
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setShowResults(true) }}
            onFocus={() => setShowResults(true)}
            className="bg-transparent outline-none text-sm w-48"
          />
          {showResults && searchResults.length > 0 && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowResults(false)} />
              <div className="absolute top-full start-0 mt-2 w-80 bg-white rounded-xl shadow-2xl border border-gray-200 z-50 max-h-80 overflow-y-auto">
                {searchResults.map(r => (
                  <button key={r.id + r.type} type="button" onClick={() => handleResultClick(r)}
                    className="w-full text-start flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer border-b border-gray-50 last:border-0">
                    <span className="text-[10px] font-medium text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded ">{tx({ tenant: 'Tenant', room: 'Room', building: 'Building' }[r.type])}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{r.full_name || r.display || r.name}</p>
                      <p className="text-xs text-gray-400">{r.phone || (r.status && statusLabel(r.status)) || r.city || ''}</p>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>}
      </div>

      <div className="flex items-center gap-2 sm:gap-4">
        <button
          onClick={toggleLang}
          className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 border border-gray-200 rounded-lg text-sm hover:bg-gray-50 transition-colors"
          title={lang === 'en' ? 'العربية' : 'English'}
        >
          <Globe className="h-4 w-4 text-gray-500" />
          <span className="text-xs font-medium">{lang === 'en' ? 'عربي' : 'EN'}</span>
        </button>

        <SyncStatus />
        <NotificationsPanel />

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="h-8 w-8 bg-blue-600 rounded-full flex items-center justify-center text-white text-sm font-medium shrink-0">
            {profile?.full_name?.charAt(0) || 'A'}
          </div>
          <div className="hidden sm:block">
            <p className="text-sm font-medium text-gray-700 leading-tight">{profile?.full_name || 'Admin'}</p>
            <p className="text-xs text-gray-400 ">{accountLabel(profile)}</p>
          </div>
        </div>
      </div>
    </header>
  )
}
