import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Menu, Globe } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { supabase } from '../lib/supabase'
import NotificationsPanel from './NotificationsPanel'

export default function Header({ onMenuClick }) {
  const { profile } = useAuth()
  const { lang, toggleLang, t } = useLanguage()
  const navigate = useNavigate()
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [showResults, setShowResults] = useState(false)

  const quickSearch = useCallback(async (q) => {
    if (!q || q.length < 2) { setSearchResults([]); return }
    const pattern = `%${q}%`
    const [tenants, rooms, buildings] = await Promise.all([
      supabase.from('tenants').select('id, full_name, phone').is('deleted_at', null).or(`full_name.ilike.${pattern},phone.ilike.${pattern}`).limit(5),
      supabase.from('rooms').select('id, room_number, status, apartments!inner(apartment_number)').is('deleted_at', null).ilike('room_number', pattern).limit(5),
      supabase.from('buildings').select('id, name, city').is('deleted_at', null).or(`name.ilike.${pattern},city.ilike.${pattern}`).limit(5)
    ])
    const results = [
      ...(tenants.data || []).map(t => ({ ...t, type: 'tenant', route: '/tenants' })),
      ...(rooms.data || []).map(r => ({ ...r, display: `Room ${r.room_number} (Apt #${r.apartments?.apartment_number})`, type: 'room', route: '/rooms' })),
      ...(buildings.data || []).map(b => ({ ...b, display: b.name, type: 'building', route: '/buildings' }))
    ]
    setSearchResults(results)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => quickSearch(searchQuery), 200)
    return () => clearTimeout(timer)
  }, [searchQuery, quickSearch])

  function handleResultClick(result) {
    navigate(result.route)
    setSearchQuery('')
    setShowResults(false)
  }

  return (
    <header className="h-14 sm:h-16 bg-white border-b border-gray-200 flex items-center justify-between px-3 sm:px-6 sticky top-0 z-30">
      <div className="flex items-center gap-2 sm:gap-4">
        <button onClick={onMenuClick} className="lg:hidden p-2 hover:bg-gray-100 rounded-lg">
          <Menu className="h-5 w-5" />
        </button>
        <div className="hidden md:flex items-center bg-gray-100 rounded-lg px-3 py-2 relative">
          <Search className="h-4 w-4 text-gray-400 mr-2 shrink-0" />
          <input
            type="text"
            placeholder={t('common.search')}
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setShowResults(true) }}
            onFocus={() => setShowResults(true)}
            className="bg-transparent outline-none text-sm w-48"
          />
          {showResults && searchResults.length > 0 && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowResults(false)} />
              <div className="absolute top-full left-0 mt-2 w-80 bg-white rounded-xl shadow-2xl border border-gray-200 z-50 max-h-80 overflow-y-auto">
                {searchResults.map(r => (
                  <div key={r.id + r.type} onClick={() => handleResultClick(r)}
                    className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer border-b border-gray-50 last:border-0">
                    <span className="text-[10px] font-medium text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded capitalize">{r.type}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{r.full_name || r.display || r.name}</p>
                      <p className="text-xs text-gray-400">{r.phone || r.status || r.city || ''}</p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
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

        <NotificationsPanel />

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="h-8 w-8 bg-blue-600 rounded-full flex items-center justify-center text-white text-sm font-medium shrink-0">
            {profile?.full_name?.charAt(0) || 'A'}
          </div>
          <div className="hidden sm:block">
            <p className="text-sm font-medium text-gray-700 leading-tight">{profile?.full_name || 'Admin'}</p>
            <p className="text-xs text-gray-400 capitalize">{t('common.admin')}</p>
          </div>
        </div>
      </div>
    </header>
  )
}
