import { useState, useMemo } from 'react'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import toast from 'react-hot-toast'
import { formatCurrency, formatCurrencyShort, generateReceiptNumber } from '../lib/currency'
import { recordPaymentWorkflow, markPaymentPaid } from '../lib/workflow'
import {
  Plus, Edit2, Trash2, AlertTriangle, CheckCircle, Printer,
  Eye, XCircle, Clock, CreditCard, FileText, Zap, Banknote
} from 'lucide-react'

const PAYMENT_TYPES = [
  { value: 'rent', label: 'Rent', icon: CreditCard },
  { value: 'deposit', label: 'Deposit', icon: Banknote },
  { value: 'utility', label: 'Utility', icon: Zap },
  { value: 'late_fee', label: 'Late Fee', icon: AlertTriangle },
  { value: 'other', label: 'Other', icon: FileText }
]

const statusColors = {
  paid: 'bg-green-100 text-green-700',
  pending: 'bg-yellow-100 text-yellow-700',
  late: 'bg-red-100 text-red-700',
  partially_paid: 'bg-blue-100 text-blue-700',
  cancelled: 'bg-gray-100 text-gray-500',
  refunded: 'bg-purple-100 text-purple-700'
}

const statusLabels = {
  paid: 'Paid', pending: 'Pending', late: 'Overdue',
  partially_paid: 'Partial', cancelled: 'Cancelled', refunded: 'Refunded'
}

const STATUS_TABS = ['', 'pending', 'paid', 'late', 'partially_paid', 'cancelled']

const emptyForm = {
  contract_id: '', tenant_id: '', room_id: '', amount: 0,
  payment_type: 'rent', payment_month: '', payment_date: '',
  status: 'pending', notes: '', invoice_id: '', is_advance: false,
  partial_amount: ''
}

function generateRefNumber() {
  const now = new Date()
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  const randPart = String(Math.floor(Math.random() * 9000) + 1000)
  return `PAY-${datePart}-${randPart}`
}

function PaymentTypeBadge({ type }) {
  const config = PAYMENT_TYPES.find(pt => pt.value === type) || PAYMENT_TYPES[4]
  const Icon = config.icon
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
      <Icon className="h-3 w-3" />
      {config.label}
    </span>
  )
}

export default function Payments() {
  const { t } = useLanguage()
  const { data: contracts } = useSupabase('contracts')
  const { data: tenants } = useSupabase('tenants')
  const { data: rooms } = useSupabase('rooms')
  const { data: payments, loading, insert, update, remove, refresh } = useSupabase('payments')
  const { data: invoices } = useSupabase('invoices')

  const [statusFilter, setStatusFilter] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [error, setError] = useState('')
  const [receiptPayment, setReceiptPayment] = useState(null)
  const [quickPayId, setQuickPayId] = useState(null)
  const [partialPayId, setPartialPayId] = useState(null)
  const [partialAmount, setPartialAmount] = useState('')
  const [detailPayment, setDetailPayment] = useState(null)

  const tenantMap = useMemo(() => {
    const map = {}
    tenants.forEach(te => { map[te.id] = te.full_name })
    return map
  }, [tenants])

  const roomMap = useMemo(() => {
    const map = {}
    rooms.forEach(r => { map[r.id] = r.room_number })
    return map
  }, [rooms])

  const invoiceMap = useMemo(() => {
    const map = {}
    invoices.forEach(inv => { map[inv.id] = inv })
    return map
  }, [invoices])

  const filteredPayments = useMemo(() => {
    if (!statusFilter) return payments
    return payments.filter(p => p.status === statusFilter)
  }, [payments, statusFilter])

  const activeContracts = useMemo(() => contracts.filter(c => c.status === 'active'), [contracts])

  const summary = useMemo(() => {
    const total = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
    const paid = payments.filter(p => p.status === 'paid').reduce((s, p) => s + (Number(p.amount) || 0), 0)
    const pending = payments.filter(p => p.status === 'pending' || p.status === 'late').reduce((s, p) => s + (Number(p.amount) || 0), 0)
    return { total, paid, pending, count: payments.length }
  }, [payments])

  function openAdd() {
    setEditing(null)
    setForm(emptyForm)
    setError('')
    setModalOpen(true)
  }

  function openEdit(row) {
    setEditing(row)
    setForm({
      contract_id: row.contract_id, tenant_id: row.tenant_id, room_id: row.room_id,
      amount: row.amount, payment_type: row.payment_type || 'rent',
      payment_month: row.payment_month?.substring(0, 10) || '',
      payment_date: row.payment_date?.substring(0, 10) || '',
      status: row.status, notes: row.notes || '',
      invoice_id: row.invoice_id || '', is_advance: row.is_advance || false,
      partial_amount: ''
    })
    setError('')
    setModalOpen(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    setError('')

    if (!editing) {
      if (!form.contract_id) { setError('Please select a contract.'); return }
      const contract = contracts.find(c => c.id === form.contract_id)
      if (contract && contract.status !== 'active') { setError('Payments can only be recorded for active contracts.'); return }

      if (form.payment_month) {
        const monthStr = form.payment_month.substring(0, 7)
        const duplicate = payments.find(p =>
          p.contract_id === form.contract_id &&
          p.payment_month?.substring(0, 7) === monthStr &&
          p.payment_type === form.payment_type &&
          p.id !== editing?.id
        )
        if (duplicate) { setError('A payment for this billing period and type already exists.'); return }
      }
    }

    setSaving(true)
    try {
      if (editing) {
        const updateData = { status: form.status, notes: form.notes, amount: form.amount, payment_date: form.payment_date, invoice_id: form.invoice_id || null }
        await update(editing.id, updateData)
        toast.success('Payment updated successfully')
        setModalOpen(false)
      } else {
        const payload = {
          ...form,
          ref_number: generateRefNumber(),
          partial_amount: form.partial_amount ? parseFloat(form.partial_amount) : null
        }
        const tenantName = tenantMap[form.tenant_id] || 'Unknown'
        const roomNumber = roomMap[form.room_id] || 'Unknown'
        await recordPaymentWorkflow(payload, tenantName, roomNumber)
        setModalOpen(false)
        if (form.status === 'paid') {
          toast.success('Payment recorded and marked as PAID. Receipt generated.')
        } else if (form.is_advance) {
          toast.success('Advance payment recorded successfully.')
        } else {
          toast.success('Payment recorded successfully.')
        }
      }
      refresh()
    } catch (err) {
      const msg = err.message || 'An error occurred'
      setError(msg)
      toast.error(msg)
    }
    setSaving(false)
  }

  async function handleQuickPay(payment) {
    setQuickPayId(payment)
  }

  async function confirmQuickPay() {
    if (!quickPayId) return
    try {
      await markPaymentPaid(quickPayId.id)
      setQuickPayId(null)
      toast.success(`Payment of ${formatCurrency(quickPayId.amount)} marked as PAID.`)
      refresh()
    } catch (err) {
      toast.error(err.message || 'Failed to process payment')
      setQuickPayId(null)
    }
  }

  async function handlePartialPay() {
    if (!partialPayId || !partialAmount) return
    const amt = parseFloat(partialAmount)
    if (isNaN(amt) || amt <= 0) { toast.error('Enter a valid amount'); return }
    if (amt > partialPayId.amount) { toast.error('Amount exceeds total due'); return }

    const newStatus = amt >= partialPayId.amount ? 'paid' : 'partially_paid'
    try {
      await update(partialPayId.id, {
        amount: amt,
        status: newStatus,
        payment_date: new Date().toISOString().split('T')[0],
        partial_amount: amt,
        ref_number: partialPayId.ref_number || generateRefNumber()
      })
      setPartialPayId(null)
      setPartialAmount('')
      toast.success(newStatus === 'paid' ? 'Payment completed in full.' : `Partial payment of ${formatCurrency(amt)} recorded.`)
      refresh()
    } catch (err) {
      toast.error(err.message || 'Failed to record partial payment')
    }
  }

  async function handleDelete() {
    if (!deleteConfirm) return
    try {
      await remove(deleteConfirm.id)
      toast.success('Payment deleted successfully')
      setDeleteConfirm(null)
    } catch (err) {
      const msg = err.message || 'Cannot delete this payment.'
      if (msg.includes('foreign key') || msg.includes('violates')) {
        toast.error('Cannot delete — this payment is referenced elsewhere.')
      } else {
        toast.error(msg)
      }
      setDeleteConfirm(null)
    }
  }

  function printReceipt(payment) {
    setReceiptPayment(payment)
    setTimeout(() => window.print(), 300)
  }

  const columns = [
    {
      key: 'ref_number', label: 'Reference',
      render: (v) => <span className="font-mono text-xs text-gray-600">{v || generateRefNumber()}</span>
    },
    {
      key: 'tenant_id', label: t('payments.tenant'),
      render: (v) => <span className="font-medium">{tenantMap[v] || '-'}</span>
    },
    {
      key: 'room_id', label: t('payments.room'),
      render: (v) => '#' + (roomMap[v] || '-')
    },
    {
      key: 'payment_type', label: 'Type',
      render: (v) => <PaymentTypeBadge type={v} />
    },
    {
      key: 'payment_month', label: t('payments.month'),
      render: (v) => v ? new Date(v).toLocaleDateString('default', { month: 'long', year: 'numeric' }) : '-'
    },
    {
      key: 'amount', label: t('payments.amount'),
      render: (v) => <span className="font-medium">{formatCurrency(v)}</span>
    },
    {
      key: 'payment_date', label: t('payments.paymentDate'),
      render: (v) => v ? new Date(v).toLocaleDateString() : '-'
    },
    {
      key: 'status', label: t('payments.status'),
      render: (v) => (
        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColors[v] || ''}`}>
          {statusLabels[v] || v}
        </span>
      )
    },
    {
      key: 'actions', label: 'Actions',
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); setDetailPayment(row) }} title="View Details" className="p-1.5 hover:bg-gray-50 rounded-lg text-gray-500">
            <Eye className="h-4 w-4" />
          </button>
          {row.status === 'pending' && (
            <>
              <button onClick={(e) => { e.stopPropagation(); handleQuickPay(row) }} title="Quick Pay" className="p-1.5 hover:bg-green-50 rounded-lg text-green-600">
                <CheckCircle className="h-4 w-4" />
              </button>
              <button onClick={(e) => { e.stopPropagation(); setPartialPayId(row); setPartialAmount('') }} title="Partial Payment" className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600">
                <CreditCard className="h-4 w-4" />
              </button>
            </>
          )}
          {row.status === 'paid' && (
            <button onClick={(e) => { e.stopPropagation(); printReceipt(row) }} title="Print Receipt" className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600">
              <Printer className="h-4 w-4" />
            </button>
          )}
          {row.status !== 'cancelled' && row.status !== 'refunded' && (
            <button onClick={(e) => { e.stopPropagation(); openEdit(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600">
              <Edit2 className="h-4 w-4" />
            </button>
          )}
          <button onClick={(e) => { e.stopPropagation(); setDeleteConfirm(row) }} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )
    }
  ]

  const inputClass = "w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('payments.title')}</h1>
          <p className="text-gray-500 text-xs sm:text-sm">{t('payments.subtitle')}</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 text-sm font-medium">
          <Plus className="h-4 w-4" /> <span className="whitespace-nowrap">{t('payments.recordPayment')}</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-3 sm:p-4">
          <p className="text-xs text-gray-500 font-medium">Total Payments</p>
          <p className="text-lg sm:text-xl font-bold text-gray-800 mt-1">{summary.count}</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-3 sm:p-4">
          <p className="text-xs text-gray-500 font-medium">Total Amount</p>
          <p className="text-lg sm:text-xl font-bold text-gray-800 mt-1">{formatCurrency(summary.total)}</p>
        </div>
        <div className="bg-green-50 rounded-xl border border-green-200 p-3 sm:p-4">
          <p className="text-xs text-green-600 font-medium">Collected</p>
          <p className="text-lg sm:text-xl font-bold text-green-700 mt-1">{formatCurrency(summary.paid)}</p>
        </div>
        <div className="bg-yellow-50 rounded-xl border border-yellow-200 p-3 sm:p-4">
          <p className="text-xs text-yellow-600 font-medium">Outstanding</p>
          <p className="text-lg sm:text-xl font-bold text-yellow-700 mt-1">{formatCurrency(summary.pending)}</p>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${statusFilter === s ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
            {s ? statusLabels[s] || s : 'All'}
            {s && (
              <span className="ml-1 text-[10px] opacity-75">
                ({payments.filter(p => p.status === s).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Data Table */}
      {loading ? (
        <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>
      ) : (
        <DataTable columns={columns} data={filteredPayments} searchPlaceholder={t('payments.searchPlaceholder')} />
      )}

      {/* Quick Pay Modal */}
      <Modal isOpen={!!quickPayId} onClose={() => setQuickPayId(null)} title="Quick Pay" size="sm">
        <div className="space-y-4">
          <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
            <p className="text-sm text-green-700 font-medium">Mark this payment as <strong>PAID</strong>?</p>
            {quickPayId && (
              <div className="mt-3 text-xs text-green-600 space-y-1">
                <p><span className="text-green-500">Reference:</span> <span className="font-mono">{quickPayId.ref_number || '-'}</span></p>
                <p><span className="text-green-500">Tenant:</span> {tenantMap[quickPayId.tenant_id]}</p>
                <p><span className="text-green-500">Room:</span> #{roomMap[quickPayId.room_id]}</p>
                <p><span className="text-green-500">Amount:</span> <strong>{formatCurrency(quickPayId.amount)}</strong></p>
                <p><span className="text-green-500">Period:</span> {quickPayId.payment_month ? new Date(quickPayId.payment_month).toLocaleDateString('default', { month: 'long', year: 'numeric' }) : '-'}</p>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setQuickPayId(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">Cancel</button>
            <button onClick={confirmQuickPay} className="px-4 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium flex items-center gap-2">
              <CheckCircle className="h-4 w-4" /> Confirm Payment
            </button>
          </div>
        </div>
      </Modal>

      {/* Partial Payment Modal */}
      <Modal isOpen={!!partialPayId} onClose={() => { setPartialPayId(null); setPartialAmount('') }} title="Partial Payment" size="sm">
        <div className="space-y-4">
          {partialPayId && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <div className="text-xs text-blue-600 space-y-1">
                <p><span className="text-blue-500">Reference:</span> <span className="font-mono">{partialPayId.ref_number || '-'}</span></p>
                <p><span className="text-blue-500">Tenant:</span> {tenantMap[partialPayId.tenant_id]}</p>
                <p><span className="text-blue-500">Room:</span> #{roomMap[partialPayId.room_id]}</p>
                <p><span className="text-blue-500">Total Due:</span> <strong>{formatCurrency(partialPayId.amount)}</strong></p>
              </div>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Payment Amount *</label>
            <input
              type="number"
              value={partialAmount}
              onChange={(e) => setPartialAmount(e.target.value)}
              className={inputClass}
              placeholder="0.00"
              min="0"
              max={partialPayId?.amount || 0}
              step="0.01"
            />
            <p className="text-xs text-gray-500 mt-1">
              Max: {partialPayId ? formatCurrency(partialPayId.amount) : '0.00'}
            </p>
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => { setPartialPayId(null); setPartialAmount('') }} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">Cancel</button>
            <button onClick={handlePartialPay} className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium flex items-center gap-2">
              <CreditCard className="h-4 w-4" /> Record Payment
            </button>
          </div>
        </div>
      </Modal>

      {/* View Detail Modal */}
      <Modal isOpen={!!detailPayment} onClose={() => setDetailPayment(null)} title="Payment Details" size="md">
        {detailPayment && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <PaymentTypeBadge type={detailPayment.payment_type} />
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColors[detailPayment.status] || ''}`}>
                {statusLabels[detailPayment.status] || detailPayment.status}
              </span>
            </div>
            <div className="bg-gray-50 rounded-xl p-4 space-y-3">
              <div className="flex justify-between py-1.5 border-b border-gray-200">
                <span className="text-sm text-gray-500">Reference No.</span>
                <span className="text-sm font-mono font-medium text-gray-800">{detailPayment.ref_number || '-'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-200">
                <span className="text-sm text-gray-500">Tenant</span>
                <span className="text-sm font-medium text-gray-800">{tenantMap[detailPayment.tenant_id] || '-'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-200">
                <span className="text-sm text-gray-500">Room</span>
                <span className="text-sm font-medium text-gray-800">#{roomMap[detailPayment.room_id] || '-'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-200">
                <span className="text-sm text-gray-500">Billing Period</span>
                <span className="text-sm font-medium text-gray-800">
                  {detailPayment.payment_month ? new Date(detailPayment.payment_month).toLocaleDateString('default', { month: 'long', year: 'numeric' }) : '-'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-200">
                <span className="text-sm text-gray-500">Amount</span>
                <span className="text-sm font-bold text-gray-800">{formatCurrency(detailPayment.amount)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-200">
                <span className="text-sm text-gray-500">Payment Date</span>
                <span className="text-sm text-gray-800">{detailPayment.payment_date ? new Date(detailPayment.payment_date).toLocaleDateString() : '-'}</span>
              </div>
              {detailPayment.invoice_id && (
                <div className="flex justify-between py-1.5 border-b border-gray-200">
                  <span className="text-sm text-gray-500">Invoice</span>
                  <span className="text-sm font-mono text-blue-600">{invoiceMap[detailPayment.invoice_id]?.invoice_number || detailPayment.invoice_id}</span>
                </div>
              )}
              {detailPayment.is_advance && (
                <div className="flex justify-between py-1.5 border-b border-gray-200">
                  <span className="text-sm text-gray-500">Type</span>
                  <span className="text-sm font-medium text-blue-600">Advance Payment</span>
                </div>
              )}
              {detailPayment.notes && (
                <div className="pt-2">
                  <p className="text-sm text-gray-500 mb-1">Notes</p>
                  <p className="text-sm text-gray-700 bg-white p-2 rounded border border-gray-200">{detailPayment.notes}</p>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDetailPayment(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">Close</button>
              {detailPayment.status === 'paid' && (
                <button onClick={() => { setDetailPayment(null); printReceipt(detailPayment) }} className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium flex items-center gap-2">
                  <Printer className="h-4 w-4" /> Print Receipt
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('payments.editPayment') : t('payments.recordPayment')} size="lg">
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('payments.contract')} *</label>
            <select value={form.contract_id} onChange={(e) => {
              const c = contracts.find(ct => ct.id === e.target.value)
              setForm({ ...form, contract_id: e.target.value, tenant_id: c?.tenant_id || '', room_id: c?.room_id || '', amount: c ? c.monthly_rent : form.amount })
            }} className={inputClass} required disabled={!!editing}>
              <option value="">{t('payments.selectContract')}</option>
              {activeContracts.map(c => (
                <option key={c.id} value={c.id}>{tenantMap[c.tenant_id]} - #{roomMap[c.room_id]} ({formatCurrencyShort(c.monthly_rent)}/mo)</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Payment Type *</label>
              <select value={form.payment_type} onChange={(e) => setForm({ ...form, payment_type: e.target.value })} className={inputClass} required disabled={!!editing}>
                {PAYMENT_TYPES.map(pt => (
                  <option key={pt.value} value={pt.value}>{pt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('payments.status')} *</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputClass} required>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="partially_paid">Partially Paid</option>
                <option value="late">Overdue</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('payments.amount')} *</label>
              <input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} className={inputClass} required min="0" step="0.01" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('payments.month')} *</label>
              <input type="date" value={form.payment_month} onChange={(e) => setForm({ ...form, payment_month: e.target.value })} className={inputClass} required />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('payments.paymentDate')}</label>
              <input type="date" value={form.payment_date} onChange={(e) => setForm({ ...form, payment_date: e.target.value })} className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Link to Invoice</label>
              <select value={form.invoice_id} onChange={(e) => setForm({ ...form, invoice_id: e.target.value })} className={inputClass}>
                <option value="">None</option>
                {invoices.map(inv => (
                  <option key={inv.id} value={inv.id}>{inv.invoice_number || inv.id}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="is_advance"
              checked={form.is_advance}
              onChange={(e) => setForm({ ...form, is_advance: e.target.checked })}
              className="h-4 w-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
            />
            <label htmlFor="is_advance" className="text-sm text-gray-700">This is an advance payment</label>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('payments.notes')}</label>
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} rows={3} placeholder="Optional notes..." />
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
            <button type="submit" disabled={saving} className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm font-medium">
              {saving ? t('buildings.saving') : editing ? t('buildings.update') : t('buildings.create')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title={t('payments.deletePayment')} size="sm">
        <div className="space-y-4">
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-red-700">Delete Protection</p>
                <p className="text-xs text-red-600 mt-1">
                  Are you sure you want to delete this payment? This action cannot be undone.
                </p>
              </div>
            </div>
            {deleteConfirm && (
              <div className="mt-3 text-xs text-red-600 space-y-0.5 ml-7">
                <p>Reference: <span className="font-mono">{deleteConfirm.ref_number || '-'}</span></p>
                <p>Tenant: {tenantMap[deleteConfirm.tenant_id]}</p>
                <p>Amount: {formatCurrency(deleteConfirm.amount)}</p>
                <p>Status: {statusLabels[deleteConfirm.status] || deleteConfirm.status}</p>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
            <button onClick={handleDelete} className="px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium flex items-center gap-2">
              <Trash2 className="h-4 w-4" /> Delete Payment
            </button>
          </div>
        </div>
      </Modal>

      {/* Receipt Overlay */}
      {receiptPayment && (
        <div className="fixed inset-0 z-50 bg-white overflow-auto" id="receipt-print">
          <div className="max-w-md mx-auto p-8">
            <div className="text-center border-b-2 border-gray-800 pb-4 mb-6">
              <h1 className="text-2xl font-bold tracking-wide">RENTMANAGER</h1>
              <p className="text-gray-500 text-sm mt-1">Payment Receipt</p>
            </div>

            <div className="space-y-3 mb-6">
              <div className="flex justify-between">
                <span className="text-gray-500">Receipt No:</span>
                <span className="font-mono font-medium">{generateReceiptNumber(receiptPayment.id)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Ref Number:</span>
                <span className="font-mono text-sm">{receiptPayment.ref_number || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Date:</span>
                <span>{receiptPayment.payment_date ? new Date(receiptPayment.payment_date).toLocaleDateString() : new Date().toLocaleDateString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Tenant:</span>
                <span className="font-medium">{tenantMap[receiptPayment.tenant_id]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Room:</span>
                <span>#{roomMap[receiptPayment.room_id]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Period:</span>
                <span>{receiptPayment.payment_month ? new Date(receiptPayment.payment_month).toLocaleDateString('default', { month: 'long', year: 'numeric' }) : '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Type:</span>
                <span className="capitalize">{receiptPayment.payment_type || 'Rent'}</span>
              </div>
              {receiptPayment.invoice_id && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Invoice:</span>
                  <span className="font-mono">{invoiceMap[receiptPayment.invoice_id]?.invoice_number || receiptPayment.invoice_id}</span>
                </div>
              )}
            </div>

            <div className="border-t-2 border-gray-800 pt-4 mb-6">
              <div className="flex justify-between text-lg font-bold">
                <span>Amount Paid</span>
                <span>{formatCurrency(receiptPayment.amount)}</span>
              </div>
              {receiptPayment.is_advance && (
                <p className="text-xs text-gray-500 mt-1 text-right">Advance Payment</p>
              )}
            </div>

            <div className="text-center text-xs text-gray-400 border-t pt-4">
              <p className="font-medium text-gray-500">Thank you for your payment</p>
              <p className="mt-1">Generated on {new Date().toLocaleString()}</p>
              <p className="mt-0.5">RentManager Property Management System</p>
            </div>

            <div className="flex justify-center gap-4 mt-6 no-print">
              <button onClick={() => setReceiptPayment(null)} className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Close</button>
              <button onClick={() => window.print()} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 flex items-center gap-2">
                <Printer className="h-4 w-4" /> Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
