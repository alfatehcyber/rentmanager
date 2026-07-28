import { useState, useMemo, useEffect, useCallback } from 'react'
import { useSupabase } from '../hooks/useSupabase'
import { supabase } from '../lib/supabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import toast from 'react-hot-toast'
import { formatCurrency } from '../lib/currency'
import {
  Plus, Edit2, Trash2, User, AlertTriangle, FileText,
  Home, CreditCard, RefreshCw, CalendarDays, Banknote,
  ArrowDownCircle, ArrowUpCircle, CheckCircle2, Circle,
  Clock, DollarSign, TrendingUp, TrendingDown
} from 'lucide-react'

const emptyForm = {
  full_name: '', phone: '', email: '', nationality: '',
  id_number: '', emergency_contact: '', notes: ''
}

const ACTIVITY_ICONS = {
  move_in: Home,
  contract_signed: FileText,
  deposit_paid: Banknote,
  deposit_refund: ArrowDownCircle,
  payment_received: CreditCard,
  contract_renewed: RefreshCw,
  move_out: ArrowUpCircle,
}
const ACTIVITY_COLORS = {
  move_in: 'bg-green-100 text-green-600 border-green-200',
  contract_signed: 'bg-blue-100 text-blue-600 border-blue-200',
  deposit_paid: 'bg-yellow-100 text-yellow-600 border-yellow-200',
  deposit_refund: 'bg-orange-100 text-orange-600 border-orange-200',
  payment_received: 'bg-emerald-100 text-emerald-600 border-emerald-200',
  contract_renewed: 'bg-purple-100 text-purple-600 border-purple-200',
  move_out: 'bg-red-100 text-red-600 border-red-200',
}

function ActivityTimelineItem({ activity, isLast }) {
  const Icon = ACTIVITY_ICONS[activity.activity_type] || Clock
  const colorClass = ACTIVITY_COLORS[activity.activity_type] || 'bg-gray-100 text-gray-600 border-gray-200'
  const date = new Date(activity.created_at).toLocaleDateString('en-MY', { year: 'numeric', month: 'short', day: 'numeric' })

  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 ${colorClass}`}>
          <Icon className="h-4 w-4" />
        </div>
        {!isLast && <div className="w-0.5 flex-1 bg-gray-200 my-1" />}
      </div>
      <div className={`pb-5 flex-1 ${isLast ? 'pb-0' : ''}`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-medium text-gray-800">{activity.title}</p>
            {activity.description && <p className="text-xs text-gray-500 mt-0.5">{activity.description}</p>}
          </div>
          <span className="text-xs text-gray-400 whitespace-nowrap">{date}</span>
        </div>
        {activity.amount != null && (
          <p className="text-sm font-semibold text-gray-700 mt-1">{formatCurrency(activity.amount)}</p>
        )}
      </div>
    </div>
  )
}

export default function Tenants() {
  const { t } = useLanguage()
  const { data: tenants, loading, insert, update, remove, refresh: refreshTenants } = useSupabase('tenants')
  const { data: contracts, refresh: refreshContracts } = useSupabase('contracts')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [viewTenant, setViewTenant] = useState(null)
  const [viewTab, setViewTab] = useState('details')
  const [error, setError] = useState('')
  const [activities, setActivities] = useState([])
  const [payments, setPayments] = useState([])
  const [loadingActivities, setLoadingActivities] = useState(false)

  const activeContracts = useMemo(() => contracts.filter(c => c.status === 'active'), [contracts])

  function openAdd() {
    setEditing(null); setForm(emptyForm); setError(''); setModalOpen(true)
  }

  function openEdit(row) {
    setEditing(row)
    setForm({
      full_name: row.full_name, phone: row.phone, email: row.email || '',
      nationality: row.nationality || '', id_number: row.id_number || '',
      emergency_contact: row.emergency_contact || '', notes: row.notes || ''
    })
    setError(''); setModalOpen(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) {
        await update(editing.id, form)
        toast.success('Tenant updated successfully')
      } else {
        await insert(form)
        toast.success('Tenant added successfully')
      }
      setModalOpen(false)
    } catch (err) {
      let msg = err.message || 'An error occurred'
      if (msg.includes('duplicate') || msg.includes('unique')) {
        if (msg.includes('phone')) msg = 'A tenant with this phone number already exists.'
        else if (msg.includes('email')) msg = 'A tenant with this email already exists.'
        else msg = 'A tenant with this information already exists.'
      }
      setError(msg)
      toast.error(msg)
      setSaving(false)
      return
    }
    setSaving(false)
  }

  async function handleDelete() {
    const hasActive = activeContracts.some(c => c.tenant_id === deleteConfirm.id)
    if (hasActive) {
      toast.error('Cannot delete tenant with active contracts')
      setDeleteConfirm(null)
      return
    }
    try {
      await remove(deleteConfirm.id)
      toast.success('Tenant deleted successfully')
      setDeleteConfirm(null)
    } catch (err) {
      let msg = err.message || 'Cannot delete this tenant.'
      if (msg.includes('foreign key') || msg.includes('violates')) {
        msg = 'Cannot delete this tenant — they have associated contracts or payments.'
      }
      toast.error(msg)
      setDeleteConfirm(null)
    }
  }

  const fetchTenantData = useCallback(async (tenantId) => {
    setLoadingActivities(true)
    try {
      const [activitiesRes, paymentsRes] = await Promise.all([
        supabase.from('tenant_activities')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('created_at', { ascending: false }),
        supabase.from('payments')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('created_at', { ascending: false })
      ])
      if (!activitiesRes.error) setActivities(activitiesRes.data || [])
      if (!paymentsRes.error) setPayments(paymentsRes.data || [])
    } catch {
      setActivities([])
      setPayments([])
    }
    setLoadingActivities(false)
  }, [])

  useEffect(() => {
    if (viewTenant) {
      setViewTab('details')
      fetchTenantData(viewTenant.id)
    } else {
      setActivities([])
      setPayments([])
    }
  }, [viewTenant, fetchTenantData])

  const tenantContracts = useMemo(() => {
    if (!viewTenant) return []
    return contracts.filter(c => c.tenant_id === viewTenant.id)
  }, [contracts, viewTenant])

  const tenantActiveContracts = useMemo(() => {
    return tenantContracts.filter(c => c.status === 'active')
  }, [tenantContracts])

  const financialSummary = useMemo(() => {
    const tenantPayments = payments.filter(p => p.tenant_id === viewTenant?.id)
    const totalPaid = tenantPayments
      .filter(p => p.status === 'paid' || p.status === 'completed')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    const totalOutstanding = tenantPayments
      .filter(p => p.status === 'pending' || p.status === 'overdue')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    const totalDeposits = tenantPayments
      .filter(p => p.payment_type === 'deposit' && (p.status === 'paid' || p.status === 'completed'))
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    const depositRefunded = tenantPayments
      .filter(p => p.payment_type === 'deposit_refund' && (p.status === 'paid' || p.status === 'completed'))
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    return { totalPaid, totalOutstanding, totalDeposits, depositRefunded }
  }, [payments, viewTenant])

  function canDeleteTenant(tenantId) {
    return !activeContracts.some(c => c.tenant_id === tenantId)
  }

  const columns = [
    {
      key: 'full_name', label: t('tenants.fullName'),
      render: (v) => <span className="font-medium text-gray-800">{v}</span>
    },
    { key: 'phone', label: t('tenants.phone') },
    { key: 'email', label: t('tenants.email'), render: (v) => v || '-' },
    { key: 'nationality', label: t('tenants.nationality'), render: (v) => v || '-' },
    {
      key: 'active_count', label: 'Active',
      render: (_, row) => {
        const count = activeContracts.filter(c => c.tenant_id === row.id).length
        return count > 0 ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-medium">
            <CheckCircle2 className="h-3 w-3" /> {count}
          </span>
        ) : <span className="text-gray-400 text-xs">0</span>
      }
    },
    {
      key: 'actions', label: t('buildings.actions'),
      render: (_, row) => (
        <div className="flex gap-2">
          <button onClick={(e) => { e.stopPropagation(); setViewTenant(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600" title="View"><User className="h-4 w-4" /></button>
          <button onClick={(e) => { e.stopPropagation(); openEdit(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600" title="Edit"><Edit2 className="h-4 w-4" /></button>
          <button onClick={(e) => { e.stopPropagation(); setDeleteConfirm(row) }} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600" title="Delete"><Trash2 className="h-4 w-4" /></button>
        </div>
      )
    }
  ]

  const inputClass = "w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
  const tabClass = (active) => `px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
    active ? 'bg-blue-100 text-blue-700' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
  }`

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('tenants.title')}</h1>
          <p className="text-gray-500 text-xs sm:text-sm">{t('tenants.subtitle')}</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 text-sm font-medium">
          <Plus className="h-4 w-4" /> <span className="whitespace-nowrap">{t('tenants.addTenant')}</span>
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>
      ) : (
        <DataTable columns={columns} data={tenants} searchPlaceholder={t('tenants.searchPlaceholder')} />
      )}

      {/* Add / Edit Modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('tenants.editTenant') : t('tenants.addTenant')} size="lg">
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.fullName')} *</label>
              <input type="text" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={inputClass} required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.phone')} *</label>
              <input type="text" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.email')}</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.nationality')}</label>
              <input type="text" value={form.nationality} onChange={(e) => setForm({ ...form, nationality: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.idPassport')}</label>
              <input type="text" value={form.id_number} onChange={(e) => setForm({ ...form, id_number: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.emergencyContact')}</label>
              <input type="text" value={form.emergency_contact} onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })} className={inputClass} />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.notes')}</label>
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} rows={3} />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
            <button type="submit" disabled={saving} className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm font-medium">
              {saving ? t('buildings.saving') : editing ? t('buildings.update') : t('buildings.create')}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Tenant Detail Modal */}
      <Modal isOpen={!!viewTenant} onClose={() => setViewTenant(null)} title={viewTenant?.full_name || t('tenants.viewDetails')} size="xl">
        {viewTenant && (
          <div className="space-y-5">
            {/* Tabs */}
            <div className="flex gap-2 border-b border-gray-200 pb-2">
              <button onClick={() => setViewTab('details')} className={tabClass(viewTab === 'details')}>Details</button>
              <button onClick={() => setViewTab('timeline')} className={tabClass(viewTab === 'timeline')}>Timeline</button>
              <button onClick={() => setViewTab('financials')} className={tabClass(viewTab === 'financials')}>Financials</button>
            </div>

            {/* Details Tab */}
            {viewTab === 'details' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
                    <User className="h-6 w-6 text-blue-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-800">{viewTenant.full_name}</p>
                    <p className="text-sm text-gray-500">{viewTenant.phone}</p>
                  </div>
                  {tenantActiveContracts.length > 0 && (
                    <span className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 bg-green-100 text-green-700 rounded-full text-xs font-medium">
                      <CheckCircle2 className="h-3 w-3" /> {tenantActiveContracts.length} Active Contract{tenantActiveContracts.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                {[
                  { label: t('tenants.email'), value: viewTenant.email || '-' },
                  { label: t('tenants.nationality'), value: viewTenant.nationality || '-' },
                  { label: t('tenants.idPassport'), value: viewTenant.id_number || '-' },
                  { label: t('tenants.emergencyContact'), value: viewTenant.emergency_contact || '-' },
                  { label: t('tenants.notes'), value: viewTenant.notes || '-' },
                  { label: t('tenants.registered'), value: new Date(viewTenant.created_at).toLocaleDateString('en-MY') }
                ].map((item) => (
                  <div key={item.label} className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">{item.label}</span>
                    <span className="text-sm font-medium text-gray-800 text-right max-w-[60%]">{item.value}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Timeline Tab */}
            {viewTab === 'timeline' && (
              <div>
                {loadingActivities ? (
                  <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" /></div>
                ) : activities.length === 0 ? (
                  <div className="text-center py-8">
                    <Clock className="h-10 w-10 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500 text-sm">No activities recorded yet.</p>
                  </div>
                ) : (
                  <div className="space-y-0 pl-1">
                    {activities.map((activity, idx) => (
                      <ActivityTimelineItem
                        key={activity.id}
                        activity={activity}
                        isLast={idx === activities.length - 1}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Financials Tab */}
            {viewTab === 'financials' && (
              <div className="space-y-5">
                {/* Summary Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
                    <TrendingUp className="h-5 w-5 text-emerald-600 mx-auto mb-1" />
                    <p className="text-xs text-emerald-600 font-medium">Total Paid</p>
                    <p className="text-sm font-bold text-emerald-800">{formatCurrency(financialSummary.totalPaid)}</p>
                  </div>
                  <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
                    <TrendingDown className="h-5 w-5 text-red-600 mx-auto mb-1" />
                    <p className="text-xs text-red-600 font-medium">Outstanding</p>
                    <p className="text-sm font-bold text-red-800">{formatCurrency(financialSummary.totalOutstanding)}</p>
                  </div>
                  <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-3 text-center">
                    <Banknote className="h-5 w-5 text-yellow-600 mx-auto mb-1" />
                    <p className="text-xs text-yellow-600 font-medium">Deposit</p>
                    <p className="text-sm font-bold text-yellow-800">{formatCurrency(financialSummary.totalDeposits)}</p>
                  </div>
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-center">
                    <ArrowDownCircle className="h-5 w-5 text-blue-600 mx-auto mb-1" />
                    <p className="text-xs text-blue-600 font-medium">Refunded</p>
                    <p className="text-sm font-bold text-blue-800">{formatCurrency(financialSummary.depositRefunded)}</p>
                  </div>
                </div>

                {/* Contracts List */}
                {tenantContracts.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold text-gray-700 mb-2">Contracts</h4>
                    <div className="space-y-2">
                      {tenantContracts.map(contract => (
                        <div key={contract.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100">
                          <div>
                            <p className="text-sm font-medium text-gray-800">
                              {contract.room_number || contract.room_id || 'N/A'}
                            </p>
                            <p className="text-xs text-gray-500">
                              {contract.start_date} - {contract.end_date || 'Ongoing'}
                            </p>
                          </div>
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                            contract.status === 'active' ? 'bg-green-100 text-green-700' :
                            contract.status === 'expired' ? 'bg-gray-100 text-gray-600' :
                            'bg-red-100 text-red-700'
                          }`}>
                            {contract.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recent Payments */}
                {payments.filter(p => p.tenant_id === viewTenant.id).length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold text-gray-700 mb-2">Recent Payments</h4>
                    <div className="space-y-2">
                      {payments.filter(p => p.tenant_id === viewTenant.id).slice(0, 10).map(payment => (
                        <div key={payment.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100">
                          <div className="flex items-center gap-2">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                              payment.status === 'paid' || payment.status === 'completed' ? 'bg-green-100 text-green-600' :
                              payment.status === 'pending' ? 'bg-yellow-100 text-yellow-600' :
                              'bg-red-100 text-red-600'
                            }`}>
                              <DollarSign className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="text-sm font-medium text-gray-800">{payment.payment_type || 'Payment'}</p>
                              <p className="text-xs text-gray-500">{new Date(payment.created_at).toLocaleDateString('en-MY')}</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-semibold text-gray-800">{formatCurrency(payment.amount)}</p>
                            <p className={`text-xs ${
                              payment.status === 'paid' || payment.status === 'completed' ? 'text-green-600' :
                              payment.status === 'pending' ? 'text-yellow-600' : 'text-red-600'
                            }`}>{payment.status}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {payments.filter(p => p.tenant_id === viewTenant.id).length === 0 && tenantContracts.length === 0 && (
                  <div className="text-center py-8">
                    <DollarSign className="h-10 w-10 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-500 text-sm">No financial records found.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title={t('tenants.deleteTenant')} size="sm">
        {(() => {
          const hasActive = !canDeleteTenant(deleteConfirm?.id)
          if (hasActive) {
            return (
              <div>
                <div className="flex items-start gap-2 p-3 bg-yellow-50 border border-yellow-200 rounded-lg mb-4">
                  <AlertTriangle className="h-5 w-5 text-yellow-500 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-yellow-700">Cannot delete this tenant</p>
                    <p className="text-xs text-yellow-600 mt-1">They have active contract(s). Terminate them first.</p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
                </div>
              </div>
            )
          }
          return (
            <div>
              <p className="text-gray-600 mb-6">{t('tenants.deleteConfirm')} <strong>{deleteConfirm?.full_name}</strong>?</p>
              <div className="flex justify-end gap-3">
                <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
                <button onClick={handleDelete} className="px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium">{t('buildings.delete')}</button>
              </div>
            </div>
          )
        })()}
      </Modal>
    </div>
  )
}
