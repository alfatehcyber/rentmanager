import { useDeferredValue, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, CreditCard, DoorOpen, FileText, Home, Receipt, Search as SearchIcon, Users } from 'lucide-react'
import { useSync } from '../hooks/useSync'
import { useLanguage } from '../contexts/LanguageContext'
import { statusLabel } from '../components/StatusBadge'
import { Pills } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { formatDate, formatMonth } from '../lib/dates'
import { tx } from '../lib/i18n'
import { invoiceNumber } from '../lib/labels'
import { searchAll } from '../lib/search'

const GROUPS = {
  tenants: ['nav.tenants', Users, r => [r.full_name, [r.phone, r.email].filter(Boolean).join(', ')]],
  rooms: ['nav.rooms', DoorOpen, r => [`${tx('Room')} ${r.room_number}`, `${r.apartment?.apartment_number || '-'}, ${statusLabel(r.status)}, ${formatCurrency(r.monthly_rent)}`]],
  buildings: ['nav.buildings', Building2, r => [r.name, `${r.address}, ${r.city}`]],
  apartments: ['nav.apartments', Home, r => [`${tx('Apartment')} ${r.apartment_number}`, r.building?.name]],
  contracts: ['nav.contracts', FileText, r => [`${r.tenant?.full_name} - ${r.room?.room_number}`, `${statusLabel(r.status)}, ${formatDate(r.start_date)} - ${formatDate(r.end_date)}`]],
  payments: ['nav.payments', CreditCard, r => [`${r.tenant?.full_name} - ${formatCurrency(r.amount)}`, `${formatMonth(r.payment_month)}, ${statusLabel(r.status)}, ${r.reference_number || ''}`]],
  invoices: ['nav.invoices', Receipt, r => [invoiceNumber(r), `${r.tenant?.full_name}, ${formatMonth(r.billing_month)}, ${statusLabel(r.status)}`]]
}

export default function Search() {
  const { t } = useLanguage()
  const { tables } = useSync()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('all')
  const text = useDeferredValue(query.trim())
  const results = useMemo(() => (text.length < 2 ? null : searchAll(tables, text)), [tables, text])
  const groups = Object.keys(GROUPS).filter(key => results?.[key]?.length)
  const count = groups.reduce((n, key) => n + results[key].length, 0)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('search.title')}</h1>
        <p className="text-gray-500 text-xs sm:text-sm">{t('search.subtitle')}</p>
      </div>
      <div className="relative">
        <SearchIcon className="absolute start-4 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-500 pointer-events-none" />
        <input type="search" value={query} onChange={e => { setQuery(e.target.value); setGroup('all') }} autoFocus
          placeholder={t('search.placeholder')} aria-label={t('search.title')}
          className="w-full ps-12 pe-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-base" />
      </div>
      {results && count === 0 && <p className="text-center py-12 text-gray-500">{t('search.noResults')}</p>}
      {count > 0 && (
        <>
          <Pills value={group} onChange={setGroup} options={[['all', tx('All'), count], ...groups.map(key => [key, t(GROUPS[key][0]), results[key].length])]} />
          {groups.filter(key => group === 'all' || group === key).map(key => {
            const [label, Icon, describe] = GROUPS[key]
            return (
              <section key={key} className="bg-white rounded-xl shadow-sm border border-gray-100">
                <h2 className="px-4 py-3 border-b border-gray-100 flex items-center gap-2 text-sm font-semibold text-gray-700"><Icon className="h-4 w-4 text-gray-500" />{t(label)}</h2>
                <ul className="divide-y divide-gray-100">
                  {results[key].map(item => {
                    const [title, subtitle] = describe(item)
                    return (
                      <li key={item.id}>
                        <Link to={`/${key}`} className="block px-4 py-3 hover:bg-gray-50">
                          <p className="text-sm font-medium text-gray-800 truncate">{title}</p>
                          <p className="text-xs text-gray-500 truncate">{subtitle}</p>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </>
      )}
    </div>
  )
}
