import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, Database, DollarSign, DoorOpen, Download, Eye, Shield, Trash2, Users } from 'lucide-react'
import { supabase, fetchAll, rpc } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, DeleteDialog, FilterSelect, IconButton, PageHeader, Tabs } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { formatDate, formatDateTime, formatMonth, timeAgo, todayISO } from '../lib/dates'
import { errorMessage } from '../lib/errors'
import { exportCSV, exportExcel } from '../lib/export'
import { tx } from '../lib/i18n'
import { UTILITY_TYPES } from '../lib/labels'
import { sumBy } from '../lib/payments'
import { accountLabel } from '../lib/roles'

const HARD_DELETED = ['deposits']

// One row per customer: what kind of business it is and how it is doing.
function AccountsTab({ accounts, reload, onOpen }) {
  const { profile } = useAuth()
  const { t } = useLanguage()
  const [deleting, setDeleting] = useState(null)
  const customers = accounts.filter(a => a.role !== 'super_admin')
  const total = key => sumBy(customers, a => Number(a[key]))

  const columns = [
    {
      key: 'full_name', label: tx('Account'), searchValue: r => `${r.full_name} ${r.business_name || ''}`,
      render: (v, r) => <><p className="font-medium">{r.business_name || v}</p>{r.business_name && <p className="text-xs text-gray-500">{v}</p>}</>
    },
    { key: 'account_type', label: tx('Type'), searchValue: accountLabel, render: (_, r) => accountLabel(r) },
    { key: 'email', label: tx('Contact'), searchValue: r => `${r.email} ${r.phone || ''}`, render: (v, r) => <span dir="ltr" className="block text-start">{v}{r.phone && <><br />{r.phone}</>}</span> },
    { key: 'buildings', label: tx('Buildings') },
    { id: 'rooms', key: 'rooms', label: tx('Occupied rooms'), render: (v, r) => `${r.occupied_rooms} / ${v}` },
    { key: 'tenants', label: tx('Tenants') },
    { key: 'received_this_month', label: tx('Received this month'), render: v => formatCurrency(v) },
    { key: 'due_now', label: tx('Due now'), render: v => formatCurrency(v) },
    { key: 'last_change_at', label: tx('Last activity'), render: (v, r) => (v || r.last_sign_in_at ? timeAgo(v || r.last_sign_in_at) : '-') },
    { key: 'created_at', label: tx('Joined'), render: v => formatDate(v) },
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => (
        <div className="flex gap-0.5">
          <IconButton icon={Eye} label={tx('Open data')} onClick={() => onOpen(r.id)} />
          {r.id !== profile.id && <IconButton icon={Trash2} color="red" label={tx('Delete')} onClick={() => setDeleting(r)} />}
        </div>
      )
    }
  ]
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard icon={Users} label={tx('Customers')} value={customers.length} color="blue" />
        <StatCard icon={DoorOpen} label={tx('Occupied rooms')} value={`${total('occupied_rooms')} / ${total('rooms')}`} color="purple" />
        <StatCard icon={DollarSign} label={tx('Received this month')} value={formatCurrency(total('received_this_month'))} color="green" />
        <StatCard icon={AlertTriangle} label={tx('Due now')} value={formatCurrency(total('due_now'))} color="red" />
      </div>
      <DataTable columns={columns} data={accounts} onRowClick={r => onOpen(r.id)} searchPlaceholder={tx('Search accounts...')} />
      <DeleteDialog item={deleting} title={tx('Delete user')} onClose={() => setDeleting(null)}
        onDelete={async u => { await rpc('admin_delete_user', { p_user_id: u.id }); await reload() }}
        message={tx('Delete {name} and all their buildings, tenants, contracts and payments? This cannot be undone.', { name: deleting?.full_name })} />
    </>
  )
}

const DATASETS = {
  buildings: ['Buildings', [['name', 'Name'], ['address', 'Address'], ['city', 'City']]],
  apartments: ['Apartments', [['apartment_number', 'Apartment'], ['floor_number', 'Floor'], ['num_rooms', 'Rooms']]],
  rooms: ['Rooms', [['room_number', 'Room'], ['monthly_rent', 'Monthly rent', 'money'], ['status', 'Status', 'status']]],
  tenants: ['Tenants', [['full_name', 'Name'], ['phone', 'Phone'], ['email', 'Email'], ['nationality', 'Nationality']]],
  contracts: ['Contracts', [['start_date', 'Start date', 'date'], ['end_date', 'End date', 'date'], ['monthly_rent', 'Monthly rent', 'money'], ['status', 'Status', 'status']]],
  payments: ['Payments', [['reference_number', 'Reference'], ['payment_month', 'Month', 'month'], ['amount', 'Amount due', 'money'], ['amount_paid', 'Received', 'money'], ['status', 'Status', 'status']]],
  invoices: ['Invoices', [['invoice_number', 'Invoice'], ['billing_month', 'Month', 'month'], ['total_due', 'Total', 'money'], ['remaining_balance', 'Balance', 'money'], ['status', 'Status', 'status']]],
  utility_bills: ['Utility bills', [['utility_type', 'Type', 'utility'], ['billing_month', 'Month', 'month'], ['total_amount', 'Total', 'money']]],
  deposits: ['Deposits', [['amount', 'Deposit', 'money'], ['refund_amount', 'Refunded', 'money'], ['status', 'Status', 'status']]],
  audit_logs: ['Activity log', [['created_at', 'Date', 'datetime'], ['action', 'Action'], ['entity_type', 'Type'], ['notes', 'Notes']]]
}

const show = {
  money: formatCurrency, date: formatDate, month: formatMonth, datetime: formatDateTime,
  utility: v => tx(UTILITY_TYPES[v]), status: v => <StatusBadge status={v} />
}

function DataTab({ accounts, owner, setOwner }) {
  const [table, setTable] = useState('buildings')
  const [loaded, setLoaded] = useState({ table: null, rows: [] })
  const ownerOf = Object.fromEntries(accounts.map(a => [a.id, a.business_name || a.full_name]))

  useEffect(() => {
    let active = true
    setLoaded({ table: null, rows: [] })
    fetchAll(() => {
      const all = supabase.from(table).select('*')
      const query = owner ? all.eq('user_id', owner) : all
      return ([...HARD_DELETED, 'audit_logs'].includes(table) ? query : query.is('deleted_at', null)).order('created_at', { ascending: false }).order('id')
    }).then(rows => { if (active) setLoaded({ table, rows }) }, err => toast.error(errorMessage(err)))
    return () => { active = false }
  }, [table, owner])

  const [, fields] = DATASETS[table]
  const ready = loaded.table === table
  const columns = [
    { key: 'user_id', label: tx('Owner'), searchValue: r => ownerOf[r.user_id], render: v => ownerOf[v] || '-' },
    ...fields.map(([key, label, kind]) => ({
      key, label: tx(label),
      searchValue: r => (kind === 'status' ? statusLabel(r[key]) : r[key]),
      render: v => (v === null ? '-' : kind ? show[kind](v) : v)
    }))
  ]

  async function run(exporter) {
    if (!loaded.rows.length) { toast.error(tx('There is nothing to export')); return }
    try {
      await exporter(loaded.rows, `${table}-${todayISO()}`)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-between gap-3">
        <div className="flex flex-wrap gap-2">
        <FilterSelect label={tx('Account')} value={owner} onChange={e => setOwner(e.target.value)}>
          <option value="">{tx('All accounts')}</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{ownerOf[a.id]}</option>)}
        </FilterSelect>
        <FilterSelect label={tx('Table')} value={table} onChange={e => setTable(e.target.value)}>
          {Object.entries(DATASETS).map(([key, [label]]) => <option key={key} value={key}>{tx(label)}</option>)}
        </FilterSelect>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={Download} disabled={!ready} onClick={() => run(exportCSV)}>CSV</Button>
          <Button variant="secondary" icon={Download} disabled={!ready} onClick={() => run(exportExcel)}>Excel</Button>
        </div>
      </div>
      {ready ? <DataTable key={table} columns={columns} data={loaded.rows} /> : <Spinner />}
    </div>
  )
}

export default function AdminDashboard() {
  const { t } = useLanguage()
  const [tab, setTab] = useState('accounts')
  const [owner, setOwner] = useState('')
  const [accounts, setAccounts] = useState(null)
  const [failed, setFailed] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [users, overview] = await Promise.all([
        fetchAll(() => supabase.from('users').select('*').order('created_at').order('id')),
        rpc('admin_account_overview', { p_today: todayISO() })
      ])
      const figures = Object.fromEntries(overview.map(o => [o.user_id, o]))
      setAccounts(users.map(u => ({ ...figures[u.id], ...u })))
      setFailed(false)
    } catch (err) {
      setFailed(true)
      toast.error(errorMessage(err))
    }
  }, [])
  useEffect(() => {
    reload()
    window.addEventListener('online', reload)
    return () => window.removeEventListener('online', reload)
  }, [reload])

  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.admin')} subtitle={tx('Accounts and data of every customer')} />
      <Tabs value={tab} onChange={setTab} tabs={[['accounts', tx('Accounts'), Shield], ['data', tx('All data'), Database]]} />
      {accounts ? (tab === 'accounts'
        ? <AccountsTab accounts={accounts} reload={reload} onOpen={id => { setOwner(id); setTab('data') }} />
        : <DataTab accounts={accounts} owner={owner} setOwner={setOwner} />)
        : failed ? <p className="text-center text-gray-500 py-16">{tx('This page needs internet. Data of other accounts is never stored on this device.')}</p> : <Spinner />}
    </div>
  )
}
