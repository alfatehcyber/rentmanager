import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertCircle, DoorOpen, Droplets, FileSpreadsheet, FileText, Printer, Shield, Table, TrendingUp, Users } from 'lucide-react'
import { supabase, fetchAll } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import Spinner from '../components/Spinner'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, FilterSelect, PageHeader, Tabs } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { currentMonth, formatDate, formatMonth, todayISO } from '../lib/dates'
import { isNative, printPage } from '../lib/native'
import { errorMessage } from '../lib/errors'
import { exportCSV, exportExcel, exportPDF } from '../lib/export'
import { tx } from '../lib/i18n'
import { PAYMENT_TYPES, ROOM_TYPES, byId, utilityName } from '../lib/labels'
import { balanceOf, isDue, receivedOf, sumBy, totalDue, totalReceived } from '../lib/payments'

// Deleted rows are loaded too: old payments still need the names of removed rooms and tenants.
async function loadReports(userId) {
  const tables = ['buildings', 'apartments', 'rooms', 'tenants', 'contracts', 'payments', 'utility_bills', 'deposits']
  const rows = await Promise.all(tables.map(table =>
    fetchAll(() => supabase.from(table).select('*').eq('user_id', userId).order('created_at', { ascending: false }).order('id'))))
  return Object.fromEntries(tables.map((table, i) => [table, rows[i]]))
}

const live = rows => rows.filter(r => !r.deleted_at)
const total = (rows, key) => sumBy(rows, r => Number(r[key] || 0))

// Column kinds: text (default), money, date, month, status. Exports get plain numbers and dates.
const money = (label, value) => ({ label, value, kind: 'money' })
const status = value => ({ label: tx('Status'), value, kind: 'status' })
const text = (label, value) => ({ label, value })
const date = (label, value) => ({ label, value, kind: 'date' })

function display(column, row) {
  const value = column.value(row)
  if (value === null || value === undefined || value === '') return '-'
  if (column.kind === 'money') return formatCurrency(value)
  if (column.kind === 'date') return formatDate(value)
  if (column.kind === 'status') return statusLabel(value)
  return value
}

function buildReport(tab, data, { month, building, apartment }) {
  const roomOf = byId(data.rooms), apartmentOf = byId(data.apartments), buildingOf = byId(data.buildings)
  const tenantOf = byId(data.tenants), contractOf = byId(data.contracts)
  const inApartment = id => (!apartment || id === apartment) && (!building || apartmentOf[id]?.building_id === building)
  const inRoom = id => (!apartment && !building) || inApartment(roomOf[id]?.apartment_id)
  const tenant = r => tenantOf[r.tenant_id]?.full_name || '-'
  const room = r => roomOf[r.room_id]?.room_number || '-'
  const apartmentName = id => `${buildingOf[apartmentOf[id]?.building_id]?.name || '-'} - ${apartmentOf[id]?.apartment_number || '-'}`

  const rooms = live(data.rooms).filter(r => inApartment(r.apartment_id))
  const contracts = live(data.contracts).filter(c => inRoom(c.room_id))
  const payments = live(data.payments).filter(p => inRoom(p.room_id))
  const active = contracts.filter(c => c.status === 'active')

  switch (tab) {
    case 'income': {
      // By rent month, so expected, received and unpaid describe the same rows.
      const rows = payments.filter(p => p.payment_month.slice(0, 7) === month && !['cancelled', 'refunded'].includes(p.status))
      return {
        period: formatMonth(`${month}-01`), rows,
        stats: [[tx('Expected'), formatCurrency(total(rows, 'amount'))], [tx('Received'), formatCurrency(totalReceived(rows))],
          [tx('Not received yet'), formatCurrency(sumBy(rows, balanceOf))],
          [tx('Cash received during the month'), formatCurrency(totalReceived(payments.filter(p => p.payment_date?.slice(0, 7) === month)))]],
        columns: [text(tx('Tenant'), tenant), text(tx('Room'), room), text(tx('Type'), r => tx(PAYMENT_TYPES[r.payment_type])),
          money(tx('Amount due'), r => r.amount), money(tx('Received'), receivedOf), money(tx('Balance'), balanceOf),
          date(tx('Payment date'), r => r.payment_date), status(r => r.status)]
      }
    }
    case 'occupancy': {
      const count = s => rooms.filter(r => r.status === s).length
      const rentOf = Object.fromEntries(active.map(c => [c.room_id, c]))
      return {
        period: tx('As of {date}', { date: formatDate(todayISO()) }), rows: rooms,
        stats: [[tx('Total rooms'), rooms.length], [statusLabel('occupied'), count('occupied')], [statusLabel('available'), count('available')],
          [tx('Occupancy rate'), `${rooms.length ? Math.round((count('occupied') / rooms.length) * 100) : 0}%`]],
        columns: [text(tx('Building'), r => buildingOf[apartmentOf[r.apartment_id]?.building_id]?.name), text(tx('Apartment'), r => apartmentOf[r.apartment_id]?.apartment_number),
          text(tx('Room'), r => r.room_number), text(tx('Type'), r => tx(ROOM_TYPES[r.room_type])),
          money(tx('Monthly rent'), r => rentOf[r.id]?.monthly_rent ?? r.monthly_rent),
          text(tx('Tenant'), r => tenantOf[rentOf[r.id]?.tenant_id]?.full_name), status(r => r.status)]
      }
    }
    case 'tenants': {
      const contractFor = Object.fromEntries(active.map(c => [c.tenant_id, c]))
      const rows = live(data.tenants).filter(p => (!building && !apartment) || contractFor[p.id])
      return {
        period: tx('As of {date}', { date: formatDate(todayISO()) }), rows,
        stats: [[tx('Tenants'), rows.length], [tx('Renting now'), rows.filter(p => contractFor[p.id]).length],
          [tx('Without a contract'), rows.filter(p => !contractFor[p.id]).length]],
        columns: [text(tx('Name'), r => r.full_name), text(tx('Phone'), r => r.phone), text(tx('Email'), r => r.email),
          text(tx('Nationality'), r => r.nationality), text(tx('Room'), r => contractFor[r.id] && room(contractFor[r.id])),
          date(tx('Contract ends'), r => contractFor[r.id]?.end_date)]
      }
    }
    case 'contracts':
      return {
        period: tx('As of {date}', { date: formatDate(todayISO()) }), rows: contracts,
        stats: ['active', 'expired', 'terminated'].map(s => [statusLabel(s), contracts.filter(c => c.status === s).length]),
        columns: [text(tx('Tenant'), tenant), text(tx('Room'), room), date(tx('Start date'), r => r.start_date), date(tx('End date'), r => r.end_date),
          money(tx('Monthly rent'), r => r.monthly_rent), money(tx('Deposit'), r => r.deposit_amount), status(r => r.status)]
      }
    case 'utilities': {
      const rows = live(data.utility_bills).filter(b => b.billing_month.slice(0, 7) === month && inApartment(b.apartment_id))
      return {
        period: formatMonth(`${month}-01`), rows,
        stats: [[tx('Total'), formatCurrency(total(rows, 'total_amount'))], [tx('Paid'), formatCurrency(total(rows.filter(b => b.is_paid), 'total_amount'))],
          [tx('Unpaid'), formatCurrency(total(rows.filter(b => !b.is_paid), 'total_amount'))]],
        columns: [text(tx('Apartment'), r => apartmentName(r.apartment_id)), text(tx('Type'), r => utilityName(r, tx)),
          money(tx('Total amount'), r => r.total_amount), status(r => (r.is_paid ? 'paid' : 'unpaid'))]
      }
    }
    case 'outstanding': {
      // Every unpaid month up to now, not only the selected one.
      const rows = payments.filter(p => isDue(p)).sort((a, b) => a.payment_month.localeCompare(b.payment_month))
      return {
        period: tx('Everything due up to {month}', { month: formatMonth(todayISO()) }), rows,
        stats: [[tx('Due now'), formatCurrency(totalDue(rows))], [tx('Unpaid items'), rows.length], [tx('Tenants who owe'), new Set(rows.map(p => p.tenant_id)).size]],
        columns: [text(tx('Tenant'), tenant), text(tx('Phone'), r => tenantOf[r.tenant_id]?.phone), text(tx('Room'), room),
          text(tx('Month'), r => formatMonth(r.payment_month)), text(tx('Type'), r => tx(PAYMENT_TYPES[r.payment_type])),
          money(tx('Amount due'), r => r.amount), money(tx('Balance'), balanceOf), status(r => r.status)]
      }
    }
    default: {
      const rows = data.deposits.filter(d => inRoom(contractOf[d.contract_id]?.room_id))
      const settled = rows.filter(d => d.status !== 'held')
      return {
        period: tx('As of {date}', { date: formatDate(todayISO()) }), rows,
        stats: [[tx('Held'), formatCurrency(total(rows.filter(d => d.status === 'held'), 'amount'))], [tx('Refunded'), formatCurrency(total(settled, 'refund_amount'))],
          [tx('Kept'), formatCurrency(total(settled, 'amount') - total(settled, 'refund_amount'))]],
        columns: [text(tx('Tenant'), tenant), text(tx('Room'), r => room({ room_id: contractOf[r.contract_id]?.room_id })), money(tx('Deposit'), r => r.amount),
          status(r => r.status), money(tx('Refunded'), r => r.refund_amount), date(tx('Settled on'), r => r.refund_date)]
      }
    }
  }
}

export default function Reports() {
  const { user } = useAuth()
  const { t } = useLanguage()
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState('income')
  const [month, setMonth] = useState(currentMonth())
  const [building, setBuilding] = useState('')
  const [apartment, setApartment] = useState('')
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    let active = true
    loadReports(user.id).then(
      result => { if (active) setData(result) },
      err => { if (active) { setFailed(true); toast.error(errorMessage(err)) } }
    )
    return () => { active = false }
  }, [user.id])

  const title = t(`reports.${tab === 'income' ? 'monthlyIncome' : tab}`)
  const buildingOf = useMemo(() => byId(data?.buildings || []), [data])

  if (failed) return <p className="text-center text-gray-500 py-16">{tx('Could not load data. Check your connection and try again.')}</p>
  if (!data) return <Spinner />

  const report = buildReport(tab, data, { month, building, apartment })
  const { columns, rows, stats, period } = report

  async function run(kind) {
    if (!rows.length) { toast.error(tx('There is nothing to export')); return }
    const filename = `${tab}-${['income', 'utilities'].includes(tab) ? month : todayISO()}`
    setExporting(true)
    try {
      if (kind === 'pdf') {
        await exportPDF({
          title, filename, rows, columns: columns.map(c => ({ label: c.label, value: r => display(c, r) })),
          subtitle: [period, ...stats.map(([label, value]) => `${label}: ${value}`)].join('  |  ')
        })
      } else {
        const plain = rows.map(r => Object.fromEntries(columns.map(c => {
          const value = c.value(r)
          return [c.label, c.kind === 'money' ? Number(value || 0) : c.kind === 'status' ? statusLabel(value) : value ?? '']
        })))
        await (kind === 'csv' ? exportCSV(plain, filename) : exportExcel(plain, filename, title))
      }
      if (!isNative) toast.success(tx('File downloaded'))
    } catch (err) {
      toast.error(errorMessage(err))
    }
    setExporting(false)
  }

  return (
    <div className="space-y-4">
      <PageHeader title={t('reports.title')} subtitle={t('reports.subtitle')}>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={Printer} onClick={printPage}>{t('reports.print')}</Button>
          <Button variant="secondary" icon={Table} disabled={exporting} onClick={() => run('csv')}>CSV</Button>
          <Button variant="secondary" icon={FileSpreadsheet} disabled={exporting} onClick={() => run('excel')}>Excel</Button>
          <Button icon={FileText} disabled={exporting} onClick={() => run('pdf')}>PDF</Button>
        </div>
      </PageHeader>

      <div className="flex flex-wrap gap-3 no-print">
        {['income', 'utilities'].includes(tab) && (
          <input type="month" aria-label={tx('Month')} value={month} onChange={e => setMonth(e.target.value || currentMonth())}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm" />
        )}
        <FilterSelect label={tx('Building')} value={building} onChange={e => { setBuilding(e.target.value); setApartment('') }}>
          <option value="">{t('rooms.allBuildings')}</option>
          {live(data.buildings).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </FilterSelect>
        <FilterSelect label={tx('Apartment')} value={apartment} onChange={e => setApartment(e.target.value)}>
          <option value="">{t('rooms.allApartments')}</option>
          {live(data.apartments).filter(a => !building || a.building_id === building).map(a => (
            <option key={a.id} value={a.id}>{buildingOf[a.building_id]?.name} - {a.apartment_number}</option>
          ))}
        </FilterSelect>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[
        ['income', t('reports.monthlyIncome'), TrendingUp], ['outstanding', t('reports.outstanding'), AlertCircle], ['occupancy', t('reports.occupancy'), DoorOpen],
        ['tenants', t('reports.tenants'), Users], ['contracts', t('reports.contracts'), FileText], ['utilities', t('reports.utilities'), Droplets], ['deposits', t('reports.deposits'), Shield]
      ]} />

      <section className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-4 sm:p-6">
          <h2 className="text-lg font-semibold text-gray-800">{title}</h2>
          <p className="text-sm text-gray-500">{period}</p>
          <dl className="flex flex-wrap gap-x-10 gap-y-4 mt-4">
            {stats.map(([label, value]) => (
              <div key={label}><dt className="text-xs text-gray-500">{label}</dt><dd className="text-xl font-bold text-gray-800">{value}</dd></div>
            ))}
          </dl>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="bg-gray-50">
              {columns.map(c => <th key={c.label} className="text-start text-xs font-semibold text-gray-500 px-4 sm:px-6 py-3 whitespace-nowrap">{c.label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {rows.length === 0 && <tr><td colSpan={columns.length} className="text-center py-12 text-gray-500">{t('common.noData')}</td></tr>}
              {rows.map(r => (
                <tr key={r.id}>
                  {columns.map(c => (
                    <td key={c.label} className="px-4 sm:px-6 py-3 text-gray-700 whitespace-nowrap">
                      {c.kind === 'status' ? <StatusBadge status={c.value(r)} /> : display(c, r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
