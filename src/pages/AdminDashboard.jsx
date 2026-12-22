import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { BarChart3, Database, Download, Shield, Trash2 } from 'lucide-react'
import { supabase, fetchAll, rpc, unwrap } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Spinner from '../components/Spinner'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, DeleteDialog, FilterSelect, IconButton, PageHeader, Tabs } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { formatDate, formatDateTime, formatMonth, todayISO } from '../lib/dates'
import { errorMessage } from '../lib/errors'
import { exportCSV, exportExcel } from '../lib/export'
import { tx } from '../lib/i18n'
import { UTILITY_TYPES } from '../lib/labels'
import { ROLE_LABELS, roleLabel } from '../lib/roles'

function UsersTab({ users, reload }) {
  const { profile } = useAuth()
  const { t } = useLanguage()
  const [deleting, setDeleting] = useState(null)

  async function changeRole(id, role) {
    try {
      unwrap(await supabase.from('users').update({ role }).eq('id', id).select().single())
      toast.success(tx('Role updated'))
      await reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const columns = [
    { key: 'full_name', label: tx('Name'), searchValue: r => r.full_name, render: v => <span className="font-medium">{v}</span> },
    { key: 'email', label: tx('Email'), searchValue: r => r.email, render: v => <span dir="ltr">{v}</span> },
    {
      key: 'role', label: tx('Role'), searchValue: r => tx(roleLabel(r.role)),
      // The last super admin must not be able to lock everyone out.
      render: (v, r) => (r.id === profile.id ? tx(roleLabel(v)) : (
        <FilterSelect label={tx('Role')} value={v} onChange={e => changeRole(r.id, e.target.value)}>
          {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{tx(label)}</option>)}
        </FilterSelect>
      ))
    },
    { key: 'created_at', label: tx('Joined'), render: v => formatDate(v) },
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => r.id !== profile.id && <IconButton icon={Trash2} color="red" label={tx('Delete')} onClick={() => setDeleting(r)} />
    }
  ]
  return (
    <>
      <DataTable columns={columns} data={users} searchPlaceholder={tx('Search users...')} />
      <DeleteDialog item={deleting} title={tx('Delete user')} onClose={() => setDeleting(null)}
        onDelete={async u => { await rpc('admin_delete_user', { p_user_id: u.id }); await reload() }}
        message={tx('Delete {name} and all their buildings, tenants, contracts and payments? This cannot be undone.', { name: deleting?.full_name })} />
    </>
  )
}

const COUNTED = [
  ['users', 'Users'], ['buildings', 'Buildings'], ['apartments', 'Apartments'], ['rooms', 'Rooms'], ['tenants', 'Tenants'],
  ['contracts', 'Contracts'], ['payments', 'Payments'], ['invoices', 'Invoices'], ['utility_bills', 'Utility bills'], ['deposits', 'Deposits']
]
const HARD_DELETED = ['users', 'deposits']

function OverviewTab() {
  const [counts, setCounts] = useState(null)
  useEffect(() => {
    let active = true
    Promise.all(COUNTED.map(async ([table]) => {
      const query = supabase.from(table).select('*', { count: 'exact', head: true })
      const { count, error } = await (HARD_DELETED.includes(table) ? query : query.is('deleted_at', null))
      if (error) throw error
      return count
    })).then(result => { if (active) setCounts(result) }, err => toast.error(errorMessage(err)))
    return () => { active = false }
  }, [])
  if (!counts) return <Spinner />
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {COUNTED.map(([table, label], i) => (
        <div key={table} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <dt className="text-xs text-gray-500">{tx(label)}</dt><dd className="text-2xl font-bold text-gray-800">{counts[i]}</dd>
        </div>
      ))}
    </dl>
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

function DataTab({ users }) {
  const [table, setTable] = useState('buildings')
  const [loaded, setLoaded] = useState({ table: null, rows: [] })
  const ownerOf = Object.fromEntries(users.map(u => [u.id, u.full_name]))

  useEffect(() => {
    let active = true
    fetchAll(() => {
      const query = supabase.from(table).select('*')
      return ([...HARD_DELETED, 'audit_logs'].includes(table) ? query : query.is('deleted_at', null)).order('created_at', { ascending: false }).order('id')
    }).then(rows => { if (active) setLoaded({ table, rows }) }, err => toast.error(errorMessage(err)))
    return () => { active = false }
  }, [table])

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
        <FilterSelect label={tx('Table')} value={table} onChange={e => setTable(e.target.value)}>
          {Object.entries(DATASETS).map(([key, [label]]) => <option key={key} value={key}>{tx(label)}</option>)}
        </FilterSelect>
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
  const [tab, setTab] = useState('users')
  const [users, setUsers] = useState(null)

  const reload = useCallback(async () => {
    try {
      setUsers(await fetchAll(() => supabase.from('users').select('*').order('created_at').order('id')))
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }, [])
  useEffect(() => { reload() }, [reload])

  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.admin')} subtitle={tx('Accounts and data of every landlord')} />
      <Tabs value={tab} onChange={setTab} tabs={[['users', tx('Users'), Shield], ['overview', tx('Overview'), BarChart3], ['data', tx('All data'), Database]]} />
      {!users ? <Spinner /> : tab === 'users' ? <UsersTab users={users} reload={reload} /> : tab === 'overview' ? <OverviewTab /> : <DataTab users={users} />}
    </div>
  )
}
