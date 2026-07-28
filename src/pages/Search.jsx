import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLanguage } from '../contexts/LanguageContext'
import { Search as SearchIcon, Building2, Home, DoorOpen, Users, FileText, CreditCard, Zap, X } from 'lucide-react'
import { formatCurrency } from '../lib/currency'

const entityIcons = {
  buildings: Building2, apartments: Home, rooms: DoorOpen,
  tenants: Users, contracts: FileText, payments: CreditCard, utility_bills: Zap
}

const entityRoutes = {
  buildings: '/buildings', apartments: '/apartments', rooms: '/rooms',
  tenants: '/tenants', contracts: '/contracts', payments: '/payments', utility_bills: '/utilities'
}

export default function Search() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState({})
  const [loading, setLoading] = useState(false)
  const [activeFilter, setActiveFilter] = useState('all')

  const performSearch = useCallback(async (q) => {
    if (!q || q.length < 2) { setResults({}); return }
    setLoading(true)
    const pattern = `%${q}%`
    const [buildings, apartments, rooms, tenants, contracts, payments, utilityBills] = await Promise.all([
      supabase.from('buildings').select('id, name, address, city').is('deleted_at', null).or(`name.ilike.${pattern},address.ilike.${pattern},city.ilike.${pattern}`).limit(10),
      supabase.from('apartments').select('id, apartment_number, building_id, buildings(name)').is('deleted_at', null).ilike('apartment_number', pattern).limit(10),
      supabase.from('rooms').select('id, room_number, apartment_id, status, monthly_rent, apartments!inner(apartment_number)').is('deleted_at', null).or(`room_number.ilike.${pattern}`).limit(10),
      supabase.from('tenants').select('id, full_name, phone, email').is('deleted_at', null).or(`full_name.ilike.${pattern},phone.ilike.${pattern},email.ilike.${pattern}`).limit(10),
      supabase.from('contracts').select('id, status, start_date, end_date, monthly_rent, tenants(full_name), rooms(room_number)').or(`notes.ilike.${pattern}`).limit(10),
      supabase.from('payments').select('id, amount, status, payment_month, payment_type, reference_number, tenants(full_name), rooms(room_number)').or(`reference_number.ilike.${pattern},notes.ilike.${pattern}`).limit(10),
      supabase.from('utility_bills').select('id, utility_type, total_amount, billing_month, is_paid, apartments(apartment_number)').is('deleted_at', null).or(`notes.ilike.${pattern},custom_name.ilike.${pattern}`).limit(10)
    ])

    setResults({
      buildings: buildings.data || [],
      apartments: apartments.data || [],
      rooms: rooms.data || [],
      tenants: tenants.data || [],
      contracts: contracts.data || [],
      payments: payments.data || [],
      utility_bills: utilityBills.data || []
    })
    setLoading(false)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => performSearch(query), 300)
    return () => clearTimeout(timer)
  }, [query, performSearch])

  const totalResults = Object.values(results).reduce((sum, arr) => sum + arr.length, 0)
  const filters = ['all', 'buildings', 'apartments', 'rooms', 'tenants', 'contracts', 'payments', 'utility_bills']

  function handleResultClick(entity, item) {
    navigate(entityRoutes[entity])
  }

  function renderItem(entity, item) {
    const Icon = entityIcons[entity] || FileText
    switch (entity) {
      case 'buildings':
        return { icon: Icon, title: item.name, subtitle: `${item.address}, ${item.city}`, route: '/buildings' }
      case 'apartments':
        return { icon: Icon, title: `Apartment #${item.apartment_number}`, subtitle: item.buildings?.name || '', route: '/apartments' }
      case 'rooms':
        return { icon: Icon, title: `Room ${item.room_number}`, subtitle: `${item.apartments?.apartment_number || ''} - ${item.status} - ${formatCurrency(item.monthly_rent)}/mo`, route: '/rooms' }
      case 'tenants':
        return { icon: Icon, title: item.full_name, subtitle: `${item.phone || ''} ${item.email ? '- ' + item.email : ''}`, route: '/tenants' }
      case 'contracts':
        return { icon: Icon, title: `${item.tenants?.full_name || 'Unknown'} - Room ${item.rooms?.room_number || ''}`, subtitle: `${item.status} | ${formatCurrency(item.monthly_rent)}/mo`, route: '/contracts' }
      case 'payments':
        return { icon: Icon, title: `${item.tenants?.full_name || 'Unknown'} - ${formatCurrency(item.amount)}`, subtitle: `${item.status} | ${item.payment_month ? new Date(item.payment_month).toLocaleDateString('default', { month: 'long', year: 'numeric' }) : ''}`, route: '/payments' }
      case 'utility_bills':
        return { icon: Icon, title: `${item.utility_type} - Apt #${item.apartments?.apartment_number || ''}`, subtitle: `${formatCurrency(item.total_amount)} | ${item.is_paid ? 'Paid' : 'Unpaid'}`, route: '/utilities' }
      default:
        return { icon: Icon, title: 'Unknown', subtitle: '', route: '/' }
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('nav.dashboard').startsWith('لو') ? 'بحث' : 'Search'}</h1>
        <p className="text-gray-500 text-xs sm:text-sm">{t('nav.dashboard').startsWith('لو') ? 'بحث في جميع البيانات' : 'Search across all data'}</p>
      </div>

      <div className="relative">
        <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
        <input
          type="text" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder={t('nav.dashboard').startsWith('لو') ? 'اكتب للبحث...' : 'Type to search buildings, rooms, tenants, payments...'}
          className="w-full pl-12 pr-10 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-base"
          autoFocus
        />
        {query && (
          <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-gray-100 rounded-lg">
            <X className="h-4 w-4 text-gray-400" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {filters.map(f => (
          <button key={f} onClick={() => setActiveFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${activeFilter === f ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
            {f === 'all' ? (t('nav.dashboard').startsWith('لو') ? 'الكل' : 'All') : f.replace('_', ' ')}
            {f !== 'all' && results[f]?.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded-full text-[10px]">{results[f].length}</span>
            )}
          </button>
        ))}
      </div>

      {loading && (
        <div className="flex justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      )}

      {!loading && query.length >= 2 && totalResults === 0 && (
        <div className="text-center py-12 text-gray-400">
          <SearchIcon className="h-12 w-12 mx-auto mb-3 text-gray-300" />
          <p className="text-sm">{t('nav.dashboard').startsWith('لو') ? 'لا توجد نتائج' : 'No results found'}</p>
        </div>
      )}

      {!loading && totalResults > 0 && (
        <div className="space-y-4">
          {Object.entries(results).map(([entity, items]) => {
            if (items.length === 0) return null
            if (activeFilter !== 'all' && activeFilter !== entity) return null
            const Icon = entityIcons[entity]
            return (
              <div key={entity} className="bg-white rounded-xl shadow-sm border border-gray-100">
                <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
                  {Icon && <Icon className="h-4 w-4 text-gray-500" />}
                  <h3 className="text-sm font-semibold text-gray-700 capitalize">{entity.replace('_', ' ')}</h3>
                  <span className="text-xs text-gray-400">({items.length})</span>
                </div>
                <div className="divide-y divide-gray-50">
                  {items.map(item => {
                    const rendered = renderItem(entity, item)
                    return (
                      <div key={item.id} onClick={() => handleResultClick(entity, item)}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer transition-colors">
                        <div className="p-2 bg-blue-50 rounded-lg text-blue-600 shrink-0">
                          <rendered.icon className="h-4 w-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{rendered.title}</p>
                          <p className="text-xs text-gray-500 truncate">{rendered.subtitle}</p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
