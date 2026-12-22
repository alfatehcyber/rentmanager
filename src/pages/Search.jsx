import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Building2, CreditCard, DoorOpen, FileText, Home, Receipt, Search as SearchIcon, Users } from 'lucide-react'
import { supabase, unwrap } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import Spinner from '../components/Spinner'
import { statusLabel } from '../components/StatusBadge'
import { Pills } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { formatDate, formatMonth } from '../lib/dates'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'
import { orIlike } from '../lib/search'

const LIMIT = 10

const GROUPS = {
  tenants: ['nav.tenants', Users, r => [r.full_name, [r.phone, r.email].filter(Boolean).join(', ')]],
  rooms: ['nav.rooms', DoorOpen, r => [`${tx('Room')} ${r.room_number}`, `${r.apartments?.apartment_number || '-'}, ${statusLabel(r.status)}, ${formatCurrency(r.monthly_rent)}`]],
  buildings: ['nav.buildings', Building2, r => [r.name, `${r.address}, ${r.city}`]],
  apartments: ['nav.apartments', Home, r => [`${tx('Apartment')} ${r.apartment_number}`, r.buildings?.name]],
  contracts: ['nav.contracts', FileText, r => [`${r.tenants?.full_name} - ${r.rooms?.room_number}`, `${statusLabel(r.status)}, ${formatDate(r.start_date)} - ${formatDate(r.end_date)}`]],
  payments: ['nav.payments', CreditCard, r => [`${r.tenants?.full_name} - ${formatCurrency(r.amount)}`, `${formatMonth(r.payment_month)}, ${statusLabel(r.status)}, ${r.reference_number || ''}`]],
  invoices: ['nav.invoices', Receipt, r => [r.invoice_number, `${r.tenants?.full_name}, ${formatMonth(r.billing_month)}, ${statusLabel(r.status)}`]]
}

async function searchAll(userId, text) {
  const from = (table, columns) => supabase.from(table).select(columns).eq('user_id', userId).is('deleted_at', null)
  const find = async (table, columns, fields) => unwrap(await from(table, columns).or(orIlike(fields, text)).limit(LIMIT))

  const [tenants, rooms, buildings, apartments] = await Promise.all([
    find('tenants', 'id, full_name, phone, email', ['full_name', 'phone', 'email', 'id_number']),
    find('rooms', 'id, room_number, status, monthly_rent, apartments(apartment_number)', ['room_number']),
    find('buildings', 'id, name, address, city', ['name', 'address', 'city']),
    find('apartments', 'id, apartment_number, buildings(name)', ['apartment_number'])
  ])

  // Contracts and payments are found through the tenant or room, not only by their own text.
  const via = [
    tenants.length && `tenant_id.in.(${tenants.map(r => r.id)})`,
    rooms.length && `room_id.in.(${rooms.map(r => r.id)})`
  ].filter(Boolean)
  const linked = async (table, columns, field, order) =>
    unwrap(await from(table, columns).or([...via, orIlike([field], text)].join(',')).order(order, { ascending: false }).limit(LIMIT))
  const [contracts, payments, invoices] = await Promise.all([
    linked('contracts', 'id, status, start_date, end_date, tenants(full_name), rooms(room_number)', 'notes', 'start_date'),
    linked('payments', 'id, amount, status, payment_month, reference_number, tenants(full_name)', 'reference_number', 'payment_month'),
    linked('invoices', 'id, invoice_number, status, billing_month, tenants(full_name)', 'invoice_number', 'billing_month')
  ])
  return { tenants, rooms, buildings, apartments, contracts, payments, invoices }
}

export default function Search() {
  const { user } = useAuth()
  const { t } = useLanguage()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState({ text: '', results: null })
  const [group, setGroup] = useState('all')
  const text = query.trim()

  useEffect(() => {
    if (text.length < 2) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const results = await searchAll(user.id, text)
        if (active) setFound({ text, results }) // a slower, older search must not win
      } catch (err) {
        if (active) { setFound({ text, results: {} }); toast.error(errorMessage(err), { id: 'search' }) }
      }
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [text, user.id])

  const waiting = text.length >= 2 && found.text !== text
  const results = text.length >= 2 && !waiting ? found.results : null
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
      {waiting && <Spinner />}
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
