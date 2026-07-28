import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth, isAdmin } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import toast from 'react-hot-toast'
import { formatCurrency } from '../lib/currency'
import {
  Users, Building2, Home, DoorOpen, FileText, CreditCard,
  Zap, Shield, Database, Download, Trash2, Edit2, Eye,
  RefreshCw, Bell, BarChart3, AlertTriangle, ChevronDown,
  CheckCircle, XCircle, Clock
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'

const TABS = [
  { key: 'users', label: 'User Management', icon: Shield },
  { key: 'overview', label: 'System Overview', icon: BarChart3 },
  { key: 'data', label: 'All Data', icon: Database },
  { key: 'stats', label: 'Database Stats', icon: Database },
]

const DATA_TABS = [
  { key: 'buildings', label: 'Buildings', icon: Building2 },
  { key: 'apartments', label: 'Apartments', icon: Home },
  { key: 'rooms', label: 'Rooms', icon: DoorOpen },
  { key: 'tenants', label: 'Tenants', icon: Users },
  { key: 'contracts', label: 'Contracts', icon: FileText },
  { key: 'payments', label: 'Payments', icon: CreditCard },
  { key: 'utilities', label: 'Utility Bills', icon: Zap },
  { key: 'deposits', label: 'Deposits', icon: CreditCard },
  { key: 'invoices', label: 'Invoices', icon: FileText },
]

const ROLES = ['super_admin', 'admin', 'manager', 'staff', 'user']

const roleColors = {
  super_admin: 'bg-red-100 text-red-700',
  admin: 'bg-purple-100 text-purple-700',
  manager: 'bg-blue-100 text-blue-700',
  staff: 'bg-green-100 text-green-700',
  user: 'bg-gray-100 text-gray-700',
}

export default function AdminDashboard() {
  const { t } = useLanguage()
  const { profile, getAllUsers, updateUserRole, deleteUser } = useAuth()
  const [activeTab, setActiveTab] = useState('users')
  const [loading, setLoading] = useState(true)

  if (!isAdmin(profile)) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center">
        <Shield className="h-12 w-12 text-gray-300 mb-3" />
        <h2 className="text-lg font-semibold text-gray-600">Access Denied</h2>
        <p className="text-sm text-gray-400 mt-1">You need administrator privileges to view this page.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">Admin Dashboard</h1>
        <p className="text-gray-500 text-xs sm:text-sm">System administration and management panel</p>
      </div>

      <div className="border-b border-gray-200">
        <nav className="flex gap-0 overflow-x-auto -mb-px">
          {TABS.map(tab => {
            const Icon = tab.icon
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === tab.key
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            )
          })}
        </nav>
      </div>

      {activeTab === 'users' && <UserManagementTab getAllUsers={getAllUsers} updateUserRole={updateUserRole} deleteUser={deleteUser} profile={profile} />}
      {activeTab === 'overview' && <SystemOverviewTab />}
      {activeTab === 'data' && <AllDataTab />}
      {activeTab === 'stats' && <DatabaseStatsTab />}
    </div>
  )
}

function UserManagementTab({ getAllUsers, updateUserRole, deleteUser, profile }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => { loadUsers() }, [])

  async function loadUsers() {
    setLoading(true)
    try {
      const data = await getAllUsers()
      setUsers(data)
    } catch (err) {
      toast.error(err.message || 'Failed to load users')
    }
    setLoading(false)
  }

  async function handleRoleChange(userId, newRole) {
    try {
      await updateUserRole(userId, newRole)
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u))
      toast.success('User role updated successfully')
    } catch (err) {
      toast.error(err.message || 'Failed to update role')
    }
  }

  async function handleDeleteUser() {
    if (!deleteTarget) return
    if (deleteTarget.id === profile?.id) {
      toast.error('You cannot delete your own account')
      setDeleteTarget(null)
      return
    }
    setDeleting(true)
    try {
      await deleteUser(deleteTarget.id)
      setUsers(prev => prev.filter(u => u.id !== deleteTarget.id))
      toast.success('User deleted successfully')
      setDeleteTarget(null)
    } catch (err) {
      toast.error(err.message || 'Failed to delete user')
    }
    setDeleting(false)
  }

  const userColumns = [
    {
      key: 'full_name', label: 'Name',
      render: (v, row) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-semibold shrink-0">
            {(v || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-medium text-gray-800 truncate">{v || 'Unnamed'}</p>
            <p className="text-xs text-gray-400 truncate">{row.email}</p>
          </div>
        </div>
      )
    },
    {
      key: 'role', label: 'Role',
      render: (v, row) => (
        <select
          value={v || 'user'}
          onChange={(e) => {
            e.stopPropagation()
            handleRoleChange(row.id, e.target.value)
          }}
          onClick={(e) => e.stopPropagation()}
          className={`px-2.5 py-1 rounded-full text-xs font-medium border-0 outline-none cursor-pointer ${roleColors[v] || roleColors.user}`}
        >
          {ROLES.map(r => (
            <option key={r} value={r} className="bg-white text-gray-800">{r.charAt(0).toUpperCase() + r.slice(1)}</option>
          ))}
        </select>
      )
    },
    {
      key: 'created_at', label: 'Joined',
      render: (v) => v ? new Date(v).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '-'
    },
    {
      key: 'actions', label: '',
      render: (_, row) => (
        <div className="flex gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); setDeleteTarget(row) }}
            disabled={row.id === profile?.id}
            className="p-1.5 hover:bg-red-50 rounded-lg text-red-500 disabled:opacity-30 disabled:cursor-not-allowed"
            title="Delete user"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-100 text-blue-600">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500">Total Users</p>
            <p className="text-lg font-bold text-gray-800">{users.length}</p>
          </div>
        </div>
        <button
          onClick={loadUsers}
          className="flex items-center gap-2 px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm font-medium"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : (
        <DataTable columns={userColumns} data={users} searchPlaceholder="Search users by name or email..." />
      )}

      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete User" size="sm">
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-3 bg-red-50 border border-red-200 rounded-lg">
            <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-red-700">Are you sure?</p>
              <p className="text-xs text-red-600 mt-1">
                This will permanently delete <strong>{deleteTarget?.full_name || deleteTarget?.email}</strong> and remove all their data. This action cannot be undone.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setDeleteTarget(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">
              Cancel
            </button>
            <button
              onClick={handleDeleteUser}
              disabled={deleting}
              className="px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 text-sm font-medium flex items-center gap-2"
            >
              {deleting ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" /> : <Trash2 className="h-4 w-4" />}
              {deleting ? 'Deleting...' : 'Delete User'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

function SystemOverviewTab() {
  const [stats, setStats] = useState({
    users: 0, buildings: 0, apartments: 0, rooms: 0,
    tenants: 0, contracts: 0, payments: 0
  })
  const [auditLogs, setAuditLogs] = useState([])
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { fetchOverview() }, [])

  async function fetchOverview() {
    try {
      const [users, buildings, apartments, rooms, tenants, contracts, payments, logs, notifs] = await Promise.all([
        supabase.from('users').select('id', { count: 'exact', head: true }),
        supabase.from('buildings').select('id', { count: 'exact', head: true }),
        supabase.from('apartments').select('id', { count: 'exact', head: true }),
        supabase.from('rooms').select('id', { count: 'exact', head: true }),
        supabase.from('tenants').select('id', { count: 'exact', head: true }),
        supabase.from('contracts').select('id', { count: 'exact', head: true }),
        supabase.from('payments').select('id', { count: 'exact', head: true }),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(10),
        supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(10),
      ])

      setStats({
        users: users.count || 0, buildings: buildings.count || 0,
        apartments: apartments.count || 0, rooms: rooms.count || 0,
        tenants: tenants.count || 0, contracts: contracts.count || 0,
        payments: payments.count || 0
      })
      setAuditLogs(logs.data || [])
      setNotifications(notifs.data || [])
    } catch (err) {
      toast.error('Failed to load system overview')
    }
    setLoading(false)
  }

  const overviewCards = [
    { label: 'Total Users', value: stats.users, icon: Users, color: 'blue' },
    { label: 'Buildings', value: stats.buildings, icon: Building2, color: 'indigo' },
    { label: 'Apartments', value: stats.apartments, icon: Home, color: 'purple' },
    { label: 'Rooms', value: stats.rooms, icon: DoorOpen, color: 'pink' },
    { label: 'Tenants', value: stats.tenants, icon: Users, color: 'green' },
    { label: 'Contracts', value: stats.contracts, icon: FileText, color: 'yellow' },
    { label: 'Payments', value: stats.payments, icon: CreditCard, color: 'red' },
  ]

  const colorMap = {
    blue: 'bg-blue-100 text-blue-600',
    indigo: 'bg-indigo-100 text-indigo-600',
    purple: 'bg-purple-100 text-purple-600',
    pink: 'bg-pink-100 text-pink-600',
    green: 'bg-green-100 text-green-600',
    yellow: 'bg-yellow-100 text-yellow-600',
    red: 'bg-red-100 text-red-600',
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
        {overviewCards.map(card => {
          const Icon = card.icon
          return (
            <div key={card.label} className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-xs text-gray-500 mb-0.5 truncate">{card.label}</p>
                  <p className="text-base sm:text-xl font-bold text-gray-800">{card.value}</p>
                </div>
                <div className={`p-2 sm:p-2.5 rounded-xl ${colorMap[card.color]} shrink-0`}>
                  <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col">
          <div className="p-4 border-b">
            <h3 className="text-base font-semibold text-gray-800 flex items-center gap-2">
              <Shield className="h-4 w-4 text-gray-500" /> Recent Audit Logs
            </h3>
          </div>
          <div className="flex-1 max-h-96 overflow-auto">
            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-gray-400 text-sm">No audit logs found</div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {auditLogs.map(log => (
                  <li key={log.id} className="px-4 py-3 hover:bg-gray-50 transition-colors">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 p-1.5 rounded-full bg-gray-100 shrink-0">
                        <Shield className="h-3 w-3 text-gray-500" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-gray-700 break-words">{log.action || log.message || 'System action'}</p>
                        <div className="flex items-center gap-2 mt-1">
                          {log.user_email && <span className="text-xs text-gray-400">{log.user_email}</span>}
                          {log.created_at && (
                            <span className="text-[10px] text-gray-400">
                              {new Date(log.created_at).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col">
          <div className="p-4 border-b">
            <h3 className="text-base font-semibold text-gray-800 flex items-center gap-2">
              <Bell className="h-4 w-4 text-gray-500" /> Recent Notifications
            </h3>
          </div>
          <div className="flex-1 max-h-96 overflow-auto">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-gray-400 text-sm">No notifications found</div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {notifications.map(n => {
                  const typeStyles = {
                    info: 'bg-blue-100 text-blue-600',
                    warning: 'bg-yellow-100 text-yellow-600',
                    error: 'bg-red-100 text-red-600',
                    success: 'bg-green-100 text-green-600',
                  }
                  return (
                    <li key={n.id} className="px-4 py-3 hover:bg-gray-50 transition-colors">
                      <div className="flex items-start gap-3">
                        <div className={`mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${typeStyles[n.type] || typeStyles.info}`}>
                          {n.type || 'info'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-gray-700 break-words">{n.message}</p>
                          {n.created_at && (
                            <p className="text-[10px] text-gray-400 mt-1">
                              {new Date(n.created_at).toLocaleString()}
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function AllDataTab() {
  const [activeDataTab, setActiveDataTab] = useState('buildings')
  const [data, setData] = useState({})
  const [loading, setLoading] = useState(true)

  useEffect(() => { fetchAllData() }, [])

  async function fetchAllData() {
    setLoading(true)
    try {
      const [buildings, apartments, rooms, tenants, contracts, payments, utilities, deposits, invoices] = await Promise.all([
        supabase.from('buildings').select('*').order('created_at', { ascending: false }),
        supabase.from('apartments').select('*').order('created_at', { ascending: false }),
        supabase.from('rooms').select('*').order('created_at', { ascending: false }),
        supabase.from('tenants').select('*').order('created_at', { ascending: false }),
        supabase.from('contracts').select('*').order('created_at', { ascending: false }),
        supabase.from('payments').select('*').order('created_at', { ascending: false }),
        supabase.from('utilities').select('*').order('created_at', { ascending: false }),
        supabase.from('deposits').select('*').order('created_at', { ascending: false }),
        supabase.from('invoices').select('*').order('created_at', { ascending: false }),
      ])

      setData({
        buildings: buildings.data || [],
        apartments: apartments.data || [],
        rooms: rooms.data || [],
        tenants: tenants.data || [],
        contracts: contracts.data || [],
        payments: payments.data || [],
        utilities: utilities.data || [],
        deposits: deposits.data || [],
        invoices: invoices.data || [],
      })
    } catch (err) {
      toast.error('Failed to load data')
    }
    setLoading(false)
  }

  function exportToCSV(tableName) {
    const rows = data[tableName]
    if (!rows || rows.length === 0) {
      toast.error('No data to export')
      return
    }
    const headers = Object.keys(rows[0])
    const csvContent = [
      headers.join(','),
      ...rows.map(row =>
        headers.map(h => {
          const val = row[h]
          if (val === null || val === undefined) return ''
          const str = String(val)
          return str.includes(',') || str.includes('"') || str.includes('\n')
            ? `"${str.replace(/"/g, '""')}"` : str
        }).join(',')
      )
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    saveAs(blob, `${tableName}_export_${new Date().toISOString().slice(0, 10)}.csv`)
    toast.success(`Exported ${rows.length} ${tableName} records to CSV`)
  }

  function exportToExcel(tableName) {
    const rows = data[tableName]
    if (!rows || rows.length === 0) {
      toast.error('No data to export')
      return
    }
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, tableName)
    XLSX.writeFile(wb, `${tableName}_export_${new Date().toISOString().slice(0, 10)}.xlsx`)
    toast.success(`Exported ${rows.length} ${tableName} records to Excel`)
  }

  function getColumns(key) {
    const baseCols = {
      buildings: [
        { key: 'name', label: 'Name', render: v => <span className="font-medium text-gray-800">{v}</span> },
        { key: 'address', label: 'Address' },
        { key: 'city', label: 'City' },
        { key: 'notes', label: 'Notes' },
      ],
      apartments: [
        { key: 'apartment_number', label: 'Apt #', render: v => <span className="font-medium">#{v}</span> },
        { key: 'floor_number', label: 'Floor' },
        { key: 'num_rooms', label: 'Rooms' },
        { key: 'num_bathrooms', label: 'Bathrooms' },
      ],
      rooms: [
        { key: 'room_number', label: 'Room #', render: v => <span className="font-medium">{v}</span> },
        {
          key: 'status', label: 'Status',
          render: v => {
            const colors = { available: 'bg-green-100 text-green-700', occupied: 'bg-red-100 text-red-700', reserved: 'bg-yellow-100 text-yellow-700', maintenance: 'bg-gray-100 text-gray-700' }
            return <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${colors[v] || ''}`}>{v}</span>
          }
        },
        { key: 'monthly_rent', label: 'Rent', render: v => <span className="font-medium">{formatCurrency(v)}</span> },
        { key: 'room_type', label: 'Type' },
      ],
      tenants: [
        { key: 'full_name', label: 'Name', render: v => <span className="font-medium text-gray-800">{v}</span> },
        { key: 'phone', label: 'Phone' },
        { key: 'email', label: 'Email' },
        { key: 'id_number', label: 'ID Number' },
      ],
      contracts: [
        { key: 'contract_number', label: 'Contract #', render: v => <span className="font-medium">{v}</span> },
        {
          key: 'status', label: 'Status',
          render: v => {
            const colors = { active: 'bg-green-100 text-green-700', expired: 'bg-red-100 text-red-700', terminated: 'bg-gray-100 text-gray-700', pending: 'bg-yellow-100 text-yellow-700' }
            return <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${colors[v] || ''}`}>{v}</span>
          }
        },
        { key: 'start_date', label: 'Start', render: v => v ? new Date(v).toLocaleDateString() : '-' },
        { key: 'end_date', label: 'End', render: v => v ? new Date(v).toLocaleDateString() : '-' },
        { key: 'monthly_rent', label: 'Rent', render: v => <span className="font-medium">{formatCurrency(v)}</span> },
      ],
      payments: [
        { key: 'payment_month', label: 'Month' },
        { key: 'amount', label: 'Amount', render: v => <span className="font-medium">{formatCurrency(v)}</span> },
        {
          key: 'status', label: 'Status',
          render: v => {
            const colors = { paid: 'bg-green-100 text-green-700', pending: 'bg-yellow-100 text-yellow-700', late: 'bg-red-100 text-red-700' }
            return <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${colors[v] || ''}`}>{v}</span>
          }
        },
        { key: 'payment_date', label: 'Date', render: v => v ? new Date(v).toLocaleDateString() : '-' },
      ],
      utilities: [
        { key: 'bill_month', label: 'Month' },
        { key: 'total_cost', label: 'Cost', render: v => <span className="font-medium">{formatCurrency(v)}</span> },
        {
          key: 'is_paid', label: 'Paid',
          render: v => v
            ? <span className="flex items-center gap-1 text-green-600"><CheckCircle className="h-3.5 w-3.5" /> Yes</span>
            : <span className="flex items-center gap-1 text-red-500"><XCircle className="h-3.5 w-3.5" /> No</span>
        },
      ],
      deposits: [
        { key: 'amount', label: 'Amount', render: v => <span className="font-medium">{formatCurrency(v)}</span> },
        { key: 'status', label: 'Status' },
        { key: 'payment_date', label: 'Date', render: v => v ? new Date(v).toLocaleDateString() : '-' },
        { key: 'notes', label: 'Notes' },
      ],
      invoices: [
        { key: 'invoice_number', label: 'Invoice #', render: v => <span className="font-medium">{v}</span> },
        { key: 'total_amount', label: 'Amount', render: v => <span className="font-medium">{formatCurrency(v)}</span> },
        { key: 'status', label: 'Status' },
        { key: 'due_date', label: 'Due Date', render: v => v ? new Date(v).toLocaleDateString() : '-' },
      ],
    }
    return baseCols[key] || [{ key: 'id', label: 'ID' }]
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    )
  }

  const currentData = data[activeDataTab] || []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1 sm:gap-2 border-b border-gray-200 pb-0">
        {DATA_TABS.map(tab => {
          const Icon = tab.icon
          const count = (data[tab.key] || []).length
          return (
            <button
              key={tab.key}
              onClick={() => setActiveDataTab(tab.key)}
              className={`flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeDataTab === tab.key
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-500">
                {count}
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">
          Showing <span className="font-semibold text-gray-800">{currentData.length}</span> {activeDataTab} records
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => exportToCSV(activeDataTab)}
            disabled={currentData.length === 0}
            className="flex items-center gap-2 px-3 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm font-medium disabled:opacity-40"
          >
            <Download className="h-4 w-4" /> CSV
          </button>
          <button
            onClick={() => exportToExcel(activeDataTab)}
            disabled={currentData.length === 0}
            className="flex items-center gap-2 px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium disabled:opacity-40"
          >
            <Download className="h-4 w-4" /> Excel
          </button>
        </div>
      </div>

      <DataTable
        columns={getColumns(activeDataTab)}
        data={currentData}
        searchPlaceholder={`Search ${activeDataTab}...`}
      />
    </div>
  )
}

function DatabaseStatsTab() {
  const [tableCounts, setTableCounts] = useState({})
  const [storageInfo, setStorageInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [lastRefresh, setLastRefresh] = useState(null)

  useEffect(() => { fetchStats() }, [])

  async function fetchStats() {
    setLoading(true)
    try {
      const tables = ['users', 'buildings', 'apartments', 'rooms', 'tenants', 'contracts', 'payments', 'utilities', 'deposits', 'invoices', 'notifications', 'audit_logs']
      const counts = {}
      const results = await Promise.all(
        tables.map(async (table) => {
          const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true })
          return { table, count: error ? 0 : (count || 0) }
        })
      )
      results.forEach(r => { counts[r.table] = r.count })
      setTableCounts(counts)

      const { data: buckets } = await supabase.storage.listBuckets()
      if (buckets) {
        let totalSize = 0
        let fileCount = 0
        for (const bucket of buckets) {
          const { data: files } = await supabase.storage.from(bucket.id).list()
          if (files) {
            fileCount += files.length
            files.forEach(f => { totalSize += f.metadata?.size || 0 })
          }
        }
        setStorageInfo({ buckets: buckets.length, files: fileCount, totalSize })
      }

      setLastRefresh(new Date())
    } catch (err) {
      toast.error('Failed to load database stats')
    }
    setLoading(false)
  }

  function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  const totalRows = Object.values(tableCounts).reduce((s, c) => s + c, 0)

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-100 text-blue-600">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">Total Tables</p>
              <p className="text-xl font-bold text-gray-800">{Object.keys(tableCounts).length}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-green-100 text-green-600">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">Total Rows</p>
              <p className="text-xl font-bold text-gray-800">{totalRows.toLocaleString()}</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-100 text-purple-600">
              <Eye className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">Storage Files</p>
              <p className="text-xl font-bold text-gray-800">{storageInfo?.files || 0}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="flex items-center justify-between p-4 border-b">
          <h3 className="text-base font-semibold text-gray-800">Table Row Counts</h3>
          <div className="flex items-center gap-3">
            {lastRefresh && (
              <span className="text-xs text-gray-400">Last refreshed: {lastRefresh.toLocaleTimeString()}</span>
            )}
            <button
              onClick={fetchStats}
              className="flex items-center gap-2 px-3 py-1.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-xs font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>
        <div className="divide-y divide-gray-100">
          {Object.entries(tableCounts).sort((a, b) => b[1] - a[1]).map(([table, count]) => (
            <div key={table} className="flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                <span className="text-sm font-medium text-gray-700">{table}</span>
              </div>
              <div className="flex items-center gap-4">
                <span className="text-sm font-semibold text-gray-800">{count.toLocaleString()}</span>
                <div className="w-24 bg-gray-100 rounded-full h-1.5">
                  <div
                    className="bg-blue-500 h-1.5 rounded-full transition-all"
                    style={{ width: `${totalRows > 0 ? Math.max(2, (count / totalRows) * 100) : 0}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {storageInfo && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <h3 className="text-base font-semibold text-gray-800 mb-3">Storage Usage</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-3 bg-gray-50 rounded-lg">
              <p className="text-xs text-gray-500 mb-1">Buckets</p>
              <p className="text-lg font-bold text-gray-800">{storageInfo.buckets}</p>
            </div>
            <div className="p-3 bg-gray-50 rounded-lg">
              <p className="text-xs text-gray-500 mb-1">Total Files</p>
              <p className="text-lg font-bold text-gray-800">{storageInfo.files}</p>
            </div>
            <div className="p-3 bg-gray-50 rounded-lg">
              <p className="text-xs text-gray-500 mb-1">Total Size</p>
              <p className="text-lg font-bold text-gray-800">{formatBytes(storageInfo.totalSize)}</p>
            </div>
          </div>
          <div className="mt-3 p-3 bg-blue-50 border border-blue-100 rounded-lg">
            <p className="text-xs text-blue-600 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              Note: Database backups are managed through the Supabase dashboard. Visit your project settings to configure backup schedules.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
