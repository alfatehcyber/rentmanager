import { useState, useMemo, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import { Plus, Edit2, Trash2, AlertTriangle, FileText, StopCircle, Eye, X, Clock, Banknote, Calendar } from 'lucide-react'
import { formatCurrency, formatCurrencyShort } from '../lib/currency'
import { createContractWorkflow, terminateContractWorkflow, checkAndNotifyExpiringContracts, autoExpireContracts } from '../lib/workflow'
import toast from 'react-hot-toast'

const emptyForm = { tenant_id: '', room_id: '', start_date: '', end_date: '', monthly_rent: 0, deposit_amount: 0, notes: '' }

const statusConfig = {
  active: { label: 'Active', bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500' },
  expired: { label: 'Expired', bg: 'bg-gray-100', text: 'text-gray-600', dot: 'bg-gray-400' },
  terminated: { label: 'Terminated', bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-500' },
  pending: { label: 'Pending', bg: 'bg-yellow-100', text: 'text-yellow-700', dot: 'bg-yellow-500' }
}

export default function Contracts() {
  const { t } = useLanguage()
  const { data: tenants } = useSupabase('tenants')
  const { data: rooms } = useSupabase('rooms')
  const { data: contracts, loading, insert, update, remove, refresh } = useSupabase('contracts')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [terminateConfirm, setTerminateConfirm] = useState(null)
  const [terminateReason, setTerminateReason] = useState('')
  const [error, setError] = useState('')
  const [detailRow, setDetailRow] = useState(null)
  const [detailPayments, setDetailPayments] = useState([])
  const [detailLoading, setDetailLoading] = useState(false)

  useEffect(() => {
    checkAndNotifyExpiringContracts().catch(() => {})
    autoExpireContracts().then(() => { refresh() }).catch(() => {})
  }, [])

  const tenantMap = useMemo(() => {
    const map = {}
    tenants.forEach(t => { map[t.id] = t.full_name })
    return map
  }, [tenants])

  const roomMap = useMemo(() => {
    const map = {}
    rooms.forEach(r => { map[r.id] = r.room_number })
    return map
  }, [rooms])

  const activeContracts = useMemo(() => contracts.filter(c => c.status === 'active'), [contracts])

  const availableRooms = useMemo(() => {
    const occupiedRoomIds = new Set(activeContracts.map(c => c.room_id))
    return rooms.filter(r => {
      if (editing && r.id === editing.room_id) return true
      return !occupiedRoomIds.has(r.id) && r.status !== 'maintenance'
    })
  }, [rooms, activeContracts, editing])

  const tenantWithActive = useMemo(() => {
    const set = new Set(activeContracts.map(c => c.tenant_id))
    return set
  }, [activeContracts])

  async function openDetail(row) {
    setDetailRow(row)
    setDetailLoading(true)
    setDetailPayments([])
    try {
      const { data } = await supabase
        .from('payments')
        .select('*')
        .eq('contract_id', row.id)
        .order('payment_month', { ascending: true })
      setDetailPayments(data || [])
    } catch {
      setDetailPayments([])
    }
    setDetailLoading(false)
  }

  function openAdd() {
    setEditing(null)
    setForm(emptyForm)
    setError('')
    setModalOpen(true)
  }

  function openEdit(row) {
    setEditing(row)
    setForm({
      tenant_id: row.tenant_id, room_id: row.room_id, start_date: row.start_date,
      end_date: row.end_date, monthly_rent: row.monthly_rent, deposit_amount: row.deposit_amount,
      notes: row.notes || ''
    })
    setError('')
    setModalOpen(true)
  }

  function validateForm() {
    if (!editing) {
      if (!form.tenant_id) { setError('Please select a tenant.'); return false }
      if (!form.room_id) { setError('Please select a room.'); return false }
      if (tenantWithActive.has(form.tenant_id)) { setError('This tenant already has an active contract.'); return false }
      if (activeContracts.some(c => c.room_id === form.room_id)) { setError('This room already has an active contract.'); return false }
      const room = rooms.find(r => r.id === form.room_id)
      if (room && room.status !== 'available') { setError('This room is not available.'); return false }
    }
    if (!form.start_date || !form.end_date) { setError('Start and end dates are required.'); return false }
    if (new Date(form.end_date) <= new Date(form.start_date)) { setError('End date must be after start date.'); return false }
    if (form.monthly_rent <= 0) { setError('Monthly rent must be greater than zero.'); return false }
    return true
  }

  async function handleSave(e) {
    e.preventDefault()
    setError('')
    if (!validateForm()) return

    setSaving(true)
    try {
      if (editing) {
        const updates = { notes: form.notes, monthly_rent: form.monthly_rent, deposit_amount: form.deposit_amount }
        await update(editing.id, updates)
        setModalOpen(false)
        toast.success('Contract updated successfully')
      } else {
        const tenantName = tenantMap[form.tenant_id] || 'Unknown'
        const roomNumber = roomMap[form.room_id] || 'Unknown'
        const paymentCount = Math.ceil((new Date(form.end_date) - new Date(form.start_date)) / (1000 * 60 * 60 * 24 * 30))
        await createContractWorkflow(form, tenantName, roomNumber)
        setModalOpen(false)
        toast.success(
          <div>
            <p className="font-medium">Contract created for {tenantName}</p>
            {form.deposit_amount > 0 && (
              <p className="text-sm mt-1">Deposit of {formatCurrency(form.deposit_amount)} recorded.</p>
            )}
            <p className="text-sm mt-1">{paymentCount} payment(s) of {formatCurrency(form.monthly_rent)} auto-generated.</p>
          </div>,
          { duration: 5000 }
        )
      }
      refresh()
    } catch (err) {
      setError(err.message || 'An error occurred')
      toast.error(err.message || 'An error occurred')
    }
    setSaving(false)
  }

  async function handleTerminate() {
    try {
      const tenantName = tenantMap[terminateConfirm.tenant_id] || 'Unknown'
      const roomNumber = roomMap[terminateConfirm.room_id] || 'Unknown'
      await terminateContractWorkflow(terminateConfirm.id, terminateReason, tenantName, roomNumber)
      setTerminateConfirm(null)
      setTerminateReason('')
      refresh()
      toast.success(`Contract for ${tenantName} terminated. Room ${roomNumber} is now available.`)
    } catch (err) {
      setTerminateConfirm(null)
      toast.error(err.message || 'Failed to terminate contract')
    }
  }

  async function handleDelete() {
    if (deleteConfirm.status === 'active') {
      setError('Cannot delete an active contract. Terminate it first.')
      setDeleteConfirm(null)
      return
    }
    try {
      await remove(deleteConfirm.id)
      setDeleteConfirm(null)
      toast.success('Contract deleted')
    } catch (err) {
      setDeleteConfirm(null)
      toast.error(err.message || 'Cannot delete this contract. It may have associated payments.')
    }
  }

  function getDuration(start, end) {
    if (!start || !end) return '-'
    const s = new Date(start)
    const e2 = new Date(end)
    const months = (e2.getFullYear() - s.getFullYear()) * 12 + (e2.getMonth() - s.getMonth())
    return `${months} ${t('contracts.months')}`
  }

  function getExpiryInfo(endDate, status) {
    if (status !== 'active') return null
    const end = new Date(endDate)
    const now = new Date()
    const diffDays = Math.ceil((end - now) / (1000 * 60 * 60 * 24))
    if (diffDays < 0) return { label: 'Expired', color: 'text-red-600', icon: true }
    if (diffDays <= 7) return { label: `${diffDays}d left`, color: 'text-red-600 font-bold', icon: true }
    if (diffDays <= 30) return { label: `${diffDays}d left`, color: 'text-orange-500 font-semibold', icon: true }
    return null
  }

  const columns = [
    { key: 'tenant_id', label: t('contracts.tenant'), render: (v) => <span className="font-medium">{tenantMap[v] || '-'}</span> },
    { key: 'room_id', label: t('contracts.room'), render: (v) => roomMap[v] || '-' },
    { key: 'start_date', label: t('contracts.startDate'), render: (v) => new Date(v).toLocaleDateString() },
    { key: 'end_date', label: t('contracts.endDate'), render: (v) => new Date(v).toLocaleDateString() },
    { key: 'start_date', label: t('contracts.duration'), render: (_, r) => getDuration(r.start_date, r.end_date) },
    { key: 'monthly_rent', label: t('contracts.rent'), render: (v) => <span className="font-medium">{formatCurrency(v)}</span> },
    {
      key: 'status', label: t('rooms.status'),
      render: (v) => {
        const s = statusConfig[v] || statusConfig.pending
        return (
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${s.bg} ${s.text}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
            {s.label}
          </span>
        )
      }
    },
    {
      key: 'end_date', label: '',
      render: (v, row) => {
        const exp = getExpiryInfo(v, row.status)
        return exp ? (
          <span className={`text-xs flex items-center gap-1 ${exp.color}`}>
            <Clock className="h-3 w-3" />
            {exp.label}
          </span>
        ) : null
      }
    },
    {
      key: 'actions', label: t('buildings.actions'),
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); openDetail(row) }} title="View Details" className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600">
            <Eye className="h-4 w-4" />
          </button>
          {row.status === 'active' && (
            <button onClick={(e) => { e.stopPropagation(); setTerminateConfirm(row); setTerminateReason('') }} title="Terminate" className="p-1.5 hover:bg-orange-50 rounded-lg text-orange-600">
              <StopCircle className="h-4 w-4" />
            </button>
          )}
          <button onClick={(e) => { e.stopPropagation(); openEdit(row) }} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-600"><Edit2 className="h-4 w-4" /></button>
          {row.status !== 'active' && (
            <button onClick={(e) => { e.stopPropagation(); setDeleteConfirm(row) }} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600"><Trash2 className="h-4 w-4" /></button>
          )}
        </div>
      )
    }
  ]

  const inputClass = "w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
  const paymentCount = form.start_date && form.end_date ? Math.ceil((new Date(form.end_date) - new Date(form.start_date)) / (1000 * 60 * 60 * 24 * 30)) : 0

  const detailPaid = detailPayments.filter(p => p.status === 'paid')
  const detailPending = detailPayments.filter(p => p.status === 'pending')
  const detailTotal = detailPayments.reduce((s, p) => s + (p.amount || 0), 0)
  const detailPaidTotal = detailPaid.reduce((s, p) => s + (p.amount || 0), 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('contracts.title')}</h1>
          <p className="text-gray-500 text-xs sm:text-sm">{t('contracts.subtitle')}</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 text-sm font-medium">
          <Plus className="h-4 w-4" /> <span className="whitespace-nowrap">{t('contracts.addContract')}</span>
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>
      ) : (
        <DataTable columns={columns} data={contracts} searchPlaceholder={t('contracts.searchPlaceholder')} />
      )}

      {/* Create / Edit Modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('contracts.editContract') : t('contracts.addContract')} size="lg">
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('contracts.tenant')} *</label>
              <select value={form.tenant_id} onChange={(e) => setForm({ ...form, tenant_id: e.target.value })} className={inputClass} required disabled={!!editing}>
                <option value="">{t('contracts.selectTenant')}</option>
                {tenants.map(ten => {
                  const hasActive = tenantWithActive.has(ten.id) && !editing
                  return (
                    <option key={ten.id} value={ten.id} disabled={hasActive} className={hasActive ? 'text-gray-400 italic' : ''}>
                      {ten.full_name}{hasActive ? ' (has active contract)' : ''}
                    </option>
                  )
                })}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('contracts.room')} *</label>
              <select value={form.room_id} onChange={(e) => {
                const room = rooms.find(r => r.id === e.target.value)
                setForm({ ...form, room_id: e.target.value, monthly_rent: room ? room.monthly_rent : form.monthly_rent })
              }} className={inputClass} required disabled={!!editing}>
                <option value="">{t('contracts.selectRoom')}</option>
                {editing && <option value={editing.room_id}>{roomMap[editing.room_id]} ({formatCurrencyShort(editing.monthly_rent)})</option>}
                {availableRooms.map(r => (
                  <option key={r.id} value={r.id}>{r.room_number} — {formatCurrencyShort(r.monthly_rent)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('contracts.startDate')} *</label>
              <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className={inputClass} required disabled={!!editing} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('contracts.endDate')} *</label>
              <input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className={inputClass} required min={form.start_date || undefined} disabled={!!editing} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('contracts.rent')} *</label>
              <input type="number" value={form.monthly_rent} onChange={(e) => setForm({ ...form, monthly_rent: parseFloat(e.target.value) || 0 })} className={inputClass} required min="0" step="0.01" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('contracts.depositAmount')}</label>
              <input type="number" value={form.deposit_amount} onChange={(e) => setForm({ ...form, deposit_amount: parseFloat(e.target.value) || 0 })} className={inputClass} min="0" step="0.01" />
            </div>
          </div>

          {!editing && form.deposit_amount > 0 && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
              <p className="text-sm text-emerald-700 font-medium flex items-center gap-1.5">
                <Banknote className="h-4 w-4" />
                Deposit of {formatCurrency(form.deposit_amount)} will be recorded
              </p>
              <p className="text-xs text-emerald-600 mt-1">
                A deposit entry will be created in the Deposits table with status "held". You can refund it from the Deposits page later.
              </p>
            </div>
          )}

          {!editing && form.start_date && form.end_date && form.monthly_rent > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <p className="text-sm text-blue-700 font-medium flex items-center gap-1.5">
                <Calendar className="h-4 w-4" />
                Auto-generated on contract creation:
              </p>
              <ul className="text-xs text-blue-600 mt-1 space-y-0.5">
                <li>• Room status → Occupied</li>
                <li>• Payment schedule → {paymentCount} monthly payment(s) of {formatCurrency(form.monthly_rent)}</li>
                <li>• Audit log entry</li>
                <li>• Notification generated</li>
              </ul>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.notes')}</label>
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} rows={3} />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
            <button type="submit" disabled={saving} className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm font-medium">
              {saving ? t('buildings.saving') : editing ? t('buildings.update') : 'Create Contract'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Terminate with Reason Modal */}
      <Modal isOpen={!!terminateConfirm} onClose={() => setTerminateConfirm(null)} title="Terminate Contract" size="sm">
        <div className="space-y-4">
          <div className="p-3 bg-orange-50 border border-orange-200 rounded-lg">
            <p className="text-sm text-orange-700">
              Terminating contract for <strong>{tenantMap[terminateConfirm?.tenant_id]}</strong> in Room <strong>{roomMap[terminateConfirm?.room_id]}</strong>.
            </p>
            <p className="text-xs text-orange-600 mt-1">This will: set room to Available, cancel pending payments, and create audit log.</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Reason for termination</label>
            <textarea
              value={terminateReason}
              onChange={(e) => setTerminateReason(e.target.value)}
              className={inputClass}
              rows={3}
              placeholder="e.g. Tenant requested early termination, non-payment, lease violation..."
            />
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setTerminateConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">Cancel</button>
            <button onClick={handleTerminate} className="px-4 py-2.5 bg-orange-600 text-white rounded-lg hover:bg-orange-700 text-sm font-medium">Terminate Contract</button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title={t('contracts.deleteContract')} size="sm">
        {deleteConfirm?.status === 'active' ? (
          <div>
            <div className="flex items-start gap-2 p-3 bg-yellow-50 border border-yellow-200 rounded-lg mb-4">
              <AlertTriangle className="h-5 w-5 text-yellow-500 shrink-0" />
              <p className="text-sm text-yellow-700">This contract is active. Terminate it first before deleting.</p>
            </div>
            <div className="flex justify-end">
              <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
            </div>
          </div>
        ) : (
          <div>
            <p className="text-gray-600 mb-2">{t('contracts.deleteConfirm')}</p>
            <p className="text-gray-400 text-sm mb-6">This will not delete associated payments.</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
              <button onClick={handleDelete} className="px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium">{t('buildings.delete')}</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Contract Detail / Payment History Modal */}
      <Modal isOpen={!!detailRow} onClose={() => setDetailRow(null)} title="Contract Details" size="lg">
        {detailRow && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">Tenant</p>
                <p className="text-sm font-medium text-gray-800">{tenantMap[detailRow.tenant_id] || '-'}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">Room</p>
                <p className="text-sm font-medium text-gray-800">{roomMap[detailRow.room_id] || '-'}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">Status</p>
                {(() => {
                  const s = statusConfig[detailRow.status] || statusConfig.pending
                  return (
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${s.bg} ${s.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
                      {s.label}
                    </span>
                  )
                })()}
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">Monthly Rent</p>
                <p className="text-sm font-medium text-gray-800">{formatCurrency(detailRow.monthly_rent)}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">Start Date</p>
                <p className="text-sm font-medium text-gray-800">{new Date(detailRow.start_date).toLocaleDateString()}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">End Date</p>
                <p className="text-sm font-medium text-gray-800">{new Date(detailRow.end_date).toLocaleDateString()}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">Duration</p>
                <p className="text-sm font-medium text-gray-800">{getDuration(detailRow.start_date, detailRow.end_date)}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500">Deposit</p>
                <p className="text-sm font-medium text-gray-800">{detailRow.deposit_amount > 0 ? formatCurrency(detailRow.deposit_amount) : '-'}</p>
              </div>
            </div>

            {detailRow.notes && (
              <div className="p-3 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">Notes</p>
                <p className="text-sm text-gray-700">{detailRow.notes}</p>
              </div>
            )}

            <div>
              <h3 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
                <FileText className="h-4 w-4" />
                Payment History ({detailPayments.length})
              </h3>

              <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="bg-green-50 rounded-lg p-2 text-center">
                  <p className="text-xs text-green-600">Paid</p>
                  <p className="text-sm font-semibold text-green-700">{detailPaid.length}/{detailPayments.length}</p>
                </div>
                <div className="bg-yellow-50 rounded-lg p-2 text-center">
                  <p className="text-xs text-yellow-600">Pending</p>
                  <p className="text-sm font-semibold text-yellow-700">{detailPending.length}</p>
                </div>
                <div className="bg-blue-50 rounded-lg p-2 text-center">
                  <p className="text-xs text-blue-600">Total</p>
                  <p className="text-sm font-semibold text-blue-700">{formatCurrency(detailPaidTotal)}</p>
                </div>
              </div>

              {detailLoading ? (
                <div className="flex justify-center py-4"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" /></div>
              ) : detailPayments.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">No payments found</p>
              ) : (
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50">
                        <th className="text-start text-xs font-semibold text-gray-500 px-3 py-2">Month</th>
                        <th className="text-start text-xs font-semibold text-gray-500 px-3 py-2">Amount</th>
                        <th className="text-start text-xs font-semibold text-gray-500 px-3 py-2">Status</th>
                        <th className="text-start text-xs font-semibold text-gray-500 px-3 py-2">Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {detailPayments.map(p => (
                        <tr key={p.id} className="hover:bg-gray-50">
                          <td className="px-3 py-2 text-gray-700">
                            {new Date(p.payment_month).toLocaleDateString('default', { month: 'short', year: 'numeric' })}
                          </td>
                          <td className="px-3 py-2 font-medium text-gray-800">{formatCurrency(p.amount)}</td>
                          <td className="px-3 py-2">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              p.status === 'paid' ? 'bg-green-100 text-green-700' :
                              p.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                              p.status === 'overdue' ? 'bg-red-100 text-red-700' :
                              'bg-gray-100 text-gray-600'
                            }`}>{p.status}</span>
                          </td>
                          <td className="px-3 py-2 text-gray-600 capitalize">{p.payment_type || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
