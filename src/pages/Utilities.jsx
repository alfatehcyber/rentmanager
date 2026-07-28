import { useState, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import { Plus, Edit2, Trash2, Eye, AlertTriangle, Check, X } from 'lucide-react'
import { formatCurrency, formatCurrencyShort } from '../lib/currency'
import toast from 'react-hot-toast'

const UTILITY_TYPES = [
  { value: 'electricity', label: 'Electricity' },
  { value: 'water', label: 'Water' },
  { value: 'internet', label: 'Internet' },
  { value: 'gas', label: 'Gas' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'custom', label: 'Custom' },
]

const DISTRIBUTION_METHODS = [
  { value: 'equal', label: 'Equal Split' },
  { value: 'manual', label: 'Manual Amounts' },
  { value: 'percentage', label: 'Percentage' },
]

const typeColors = {
  electricity: 'bg-yellow-100 text-yellow-700',
  water: 'bg-blue-100 text-blue-700',
  internet: 'bg-purple-100 text-purple-700',
  gas: 'bg-orange-100 text-orange-700',
  maintenance: 'bg-gray-100 text-gray-700',
  custom: 'bg-pink-100 text-pink-700',
}

const emptyForm = {
  apartment_id: '',
  billing_month: '',
  utility_type: 'electricity',
  custom_name: '',
  total_amount: 0,
  distribution_method: 'equal',
  occupied_only: true,
  notes: '',
}

export default function Utilities() {
  const { t } = useLanguage()
  const { data: buildings } = useSupabase('buildings')
  const { data: allApartments } = useSupabase('apartments')
  const { data: allRooms } = useSupabase('rooms')
  const { data: bills, loading, remove, refresh } = useSupabase('utility_bills')

  const [buildingFilter, setBuildingFilter] = useState('')
  const [apartmentFilter, setApartmentFilter] = useState('')
  const [formBuildingFilter, setFormBuildingFilter] = useState('')

  const [createModal, setCreateModal] = useState(false)
  const [viewModal, setViewModal] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)

  const [form, setForm] = useState(emptyForm)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)

  const [manualAmounts, setManualAmounts] = useState({})
  const [manualPercentages, setManualPercentages] = useState({})

  const [viewBill, setViewBill] = useState(null)
  const [viewDistributions, setViewDistributions] = useState([])
  const [viewLoading, setViewLoading] = useState(false)

  const apartmentMap = useMemo(() => {
    const map = {}
    allApartments.forEach(a => { map[a.id] = a.apartment_number })
    return map
  }, [allApartments])

  const roomMap = useMemo(() => {
    const map = {}
    allRooms.forEach(r => { map[r.id] = r.room_number })
    return map
  }, [allRooms])

  const formApartments = useMemo(() => {
    if (formBuildingFilter) return allApartments.filter(a => a.building_id === formBuildingFilter)
    return allApartments
  }, [allApartments, formBuildingFilter])

  const filteredBills = useMemo(() => {
    if (!apartmentFilter) return bills
    return bills.filter(b => b.apartment_id === apartmentFilter)
  }, [bills, apartmentFilter])

  const formRooms = useMemo(() => {
    if (!form.apartment_id) return []
    let rooms = allRooms.filter(r => r.apartment_id === form.apartment_id && !r.deleted_at)
    if (form.occupied_only) rooms = rooms.filter(r => r.status === 'occupied')
    return rooms.sort((a, b) => (a.room_number || '').localeCompare(b.room_number || ''))
  }, [allRooms, form.apartment_id, form.occupied_only])

  const previewRows = useMemo(() => {
    if (!formRooms.length || !form.total_amount) return []
    return formRooms.map(r => {
      let amount, percentage
      if (form.distribution_method === 'equal') {
        amount = Math.round(form.total_amount / formRooms.length * 100) / 100
        percentage = Math.round(100 / formRooms.length * 100) / 100
      } else if (form.distribution_method === 'manual') {
        amount = manualAmounts[r.id] || 0
        percentage = form.total_amount > 0 ? Math.round(amount / form.total_amount * 100 * 100) / 100 : 0
      } else {
        percentage = manualPercentages[r.id] || 0
        amount = Math.round(form.total_amount * percentage / 100 * 100) / 100
      }
      return { room_id: r.id, room_number: r.room_number, amount, percentage }
    })
  }, [formRooms, form.total_amount, form.distribution_method, manualAmounts, manualPercentages])

  const totalDistributed = useMemo(() => previewRows.reduce((s, r) => s + r.amount, 0), [previewRows])
  const totalPercentage = useMemo(() => previewRows.reduce((s, r) => s + r.percentage, 0), [previewRows])

  const isDistributionValid = useMemo(() => {
    if (!previewRows.length) return false
    if (form.distribution_method === 'percentage') return Math.abs(totalPercentage - 100) < 0.1
    return Math.abs(totalDistributed - form.total_amount) < 0.02
  }, [previewRows, form.distribution_method, totalDistributed, totalPercentage, form.total_amount])

  const canSave = form.apartment_id && form.billing_month && form.total_amount > 0 && formRooms.length > 0 && isDistributionValid

  function resetDistributions() {
    setManualAmounts({})
    setManualPercentages({})
  }

  function openAdd() {
    setEditing(null)
    setForm(emptyForm)
    setFormBuildingFilter('')
    resetDistributions()
    setCreateModal(true)
  }

  function openEdit(bill) {
    const apt = allApartments.find(a => a.id === bill.apartment_id)
    setFormBuildingFilter(apt?.building_id || '')
    setEditing(bill)
    setForm({
      apartment_id: bill.apartment_id,
      billing_month: bill.billing_month?.substring(0, 7) || '',
      utility_type: bill.utility_type,
      custom_name: bill.custom_name || '',
      total_amount: bill.total_amount,
      distribution_method: bill.distribution_method || 'equal',
      occupied_only: bill.occupied_only !== false,
      notes: bill.notes || '',
    })
    loadDistributions(bill.id)
    setCreateModal(true)
  }

  async function loadDistributions(billId) {
    const { data } = await supabase.from('utility_distributions').select('*').eq('utility_bill_id', billId)
    if (data) {
      const amounts = {}
      const pcts = {}
      data.forEach(d => {
        amounts[d.room_id] = d.amount
        pcts[d.room_id] = d.percentage
      })
      setManualAmounts(amounts)
      setManualPercentages(pcts)
    }
  }

  async function openView(bill) {
    setViewBill(bill)
    setViewLoading(true)
    setViewModal(true)
    const { data } = await supabase.from('utility_distributions').select('*').eq('utility_bill_id', bill.id)
    setViewDistributions(data || [])
    setViewLoading(false)
  }

  function handleFormChange(field, value) {
    setForm(prev => ({ ...prev, [field]: value }))
    if (['apartment_id', 'occupied_only', 'distribution_method'].includes(field)) resetDistributions()
  }

  async function handleSave(e) {
    e.preventDefault()
    if (!canSave) {
      if (!isDistributionValid) toast.error('Distribution amounts must equal the total bill')
      return
    }
    setSaving(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const userId = user?.id

      const billData = {
        apartment_id: form.apartment_id,
        billing_month: form.billing_month + '-01',
        utility_type: form.utility_type,
        custom_name: form.utility_type === 'custom' ? form.custom_name : null,
        total_amount: parseFloat(form.total_amount),
        distribution_method: form.distribution_method,
        occupied_only: form.occupied_only,
        notes: form.notes || '',
        user_id: userId,
      }

      let billId
      if (editing) {
        const { error } = await supabase.from('utility_bills').update(billData).eq('id', editing.id)
        if (error) throw error
        billId = editing.id
        await supabase.from('utility_distributions').delete().eq('utility_bill_id', billId)
        toast.success('Bill updated successfully')
      } else {
        const { data: bill, error: billError } = await supabase.from('utility_bills').insert(billData).select().single()
        if (billError) throw billError
        billId = bill.id
        toast.success('Bill created successfully')
      }

      if (previewRows.length > 0) {
        const { data: { user: currentUser } } = await supabase.auth.getUser()
        const currentUserId = currentUser?.id
        const distData = previewRows.map(r => ({
          utility_bill_id: billId,
          room_id: r.room_id,
          amount: r.amount,
          percentage: r.percentage,
          is_paid: false,
          paid_amount: 0,
          user_id: currentUserId,
        }))
        const { error: distError } = await supabase.from('utility_distributions').insert(distData)
        if (distError) throw distError
      }

      setCreateModal(false)
      refresh()
    } catch (err) {
      toast.error(err.message || 'Failed to save bill')
    }
    setSaving(false)
  }

  async function handleDelete() {
    if (!deleteConfirm) return
    try {
      await supabase.from('utility_distributions').delete().eq('utility_bill_id', deleteConfirm.id)
      await remove(deleteConfirm.id)
      setDeleteConfirm(null)
      toast.success('Bill deleted successfully')
    } catch (err) {
      toast.error(err.message || 'Failed to delete bill')
    }
  }

  const columns = [
    {
      key: 'utility_type',
      label: 'Type',
      render: (v, row) => (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${typeColors[v] || 'bg-gray-100 text-gray-700'}`}>
          {v === 'custom' ? row.custom_name || 'Custom' : v}
        </span>
      ),
    },
    {
      key: 'billing_month',
      label: 'Month',
      render: (v) => v ? new Date(v).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : '-',
    },
    {
      key: 'apartment_id',
      label: 'Apartment',
      render: (v) => <span className="font-medium">#{apartmentMap[v] || '-'}</span>,
    },
    {
      key: 'total_amount',
      label: 'Amount',
      render: (v) => <span className="font-semibold">{formatCurrency(v)}</span>,
    },
    {
      key: 'distribution_method',
      label: 'Distribution',
      render: (v) => (
        <span className="capitalize text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full font-medium">{v}</span>
      ),
    },
    {
      key: 'is_paid',
      label: 'Status',
      render: (v) => v
        ? <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-700"><Check className="h-3 w-3" /> Paid</span>
        : <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700"><X className="h-3 w-3" /> Unpaid</span>,
    },
    {
      key: 'actions',
      label: '',
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); openView(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600" title="View distribution">
            <Eye className="h-4 w-4" />
          </button>
          <button onClick={(e) => { e.stopPropagation(); openEdit(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600" title="Edit">
            <Edit2 className="h-4 w-4" />
          </button>
          <button onClick={(e) => { e.stopPropagation(); setDeleteConfirm(row) }} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600" title="Delete">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ]

  const inputClass = "w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
  const selectClass = "w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-sm"

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Utility Bills</h1>
          <p className="text-gray-500 text-sm">Manage and distribute utility costs across rooms</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 text-sm font-medium whitespace-nowrap">
          <Plus className="h-4 w-4" /> New Bill
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <select value={buildingFilter} onChange={(e) => { setBuildingFilter(e.target.value); setApartmentFilter('') }} className="px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white">
          <option value="">All Buildings</option>
          {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select value={apartmentFilter} onChange={(e) => setApartmentFilter(e.target.value)} className="px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white">
          <option value="">All Apartments</option>
          {(buildingFilter ? allApartments.filter(a => a.building_id === buildingFilter) : allApartments).map(a => (
            <option key={a.id} value={a.id}>#{a.apartment_number}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>
      ) : (
        <DataTable columns={columns} data={filteredBills} searchPlaceholder="Search bills..." />
      )}

      <Modal isOpen={createModal} onClose={() => setCreateModal(false)} title={editing ? 'Edit Utility Bill' : 'New Utility Bill'} size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Building</label>
              <select value={formBuildingFilter} onChange={(e) => { setFormBuildingFilter(e.target.value); handleFormChange('apartment_id', '') }} className={selectClass}>
                <option value="">All Buildings</option>
                {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Apartment *</label>
              <select value={form.apartment_id} onChange={(e) => handleFormChange('apartment_id', e.target.value)} className={selectClass} required>
                <option value="">Select apartment</option>
                {formApartments.map(a => <option key={a.id} value={a.id}>#{a.apartment_number}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Billing Month *</label>
              <input type="month" value={form.billing_month} onChange={(e) => handleFormChange('billing_month', e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Utility Type *</label>
              <select value={form.utility_type} onChange={(e) => handleFormChange('utility_type', e.target.value)} className={selectClass}>
                {UTILITY_TYPES.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}
              </select>
            </div>
          </div>

          {form.utility_type === 'custom' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Custom Name *</label>
              <input type="text" value={form.custom_name} onChange={(e) => handleFormChange('custom_name', e.target.value)} className={inputClass} placeholder="e.g. Sewerage" required />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Total Amount (RM) *</label>
            <input type="number" value={form.total_amount || ''} onChange={(e) => handleFormChange('total_amount', parseFloat(e.target.value) || 0)} className={inputClass} min="0" step="0.01" placeholder="0.00" required />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Distribution Method</label>
              <select value={form.distribution_method} onChange={(e) => handleFormChange('distribution_method', e.target.value)} className={selectClass}>
                {DISTRIBUTION_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <div className="relative">
                  <input type="checkbox" checked={form.occupied_only} onChange={(e) => handleFormChange('occupied_only', e.target.checked)} className="sr-only peer" />
                  <div className="w-11 h-6 bg-gray-200 rounded-full peer peer-checked:bg-blue-600 transition-colors" />
                  <div className="absolute left-[2px] top-[2px] w-5 h-5 bg-white rounded-full shadow transition-transform peer-checked:translate-x-5" />
                </div>
                <span className="text-sm font-medium text-gray-700">Occupied rooms only</span>
              </label>
            </div>
          </div>

          {formRooms.length === 0 && form.apartment_id && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 flex items-start gap-2">
              <AlertTriangle className="h-5 w-5 text-yellow-500 shrink-0 mt-0.5" />
              <p className="text-sm text-yellow-700">
                {form.occupied_only ? 'No occupied rooms found in this apartment.' : 'No rooms found in this apartment.'}
              </p>
            </div>
          )}

          {previewRows.length > 0 && (
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-gray-50 px-4 py-2.5 border-b">
                <h3 className="text-sm font-semibold text-gray-700">Bill Distribution Preview</h3>
              </div>
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b">
                      <th className="text-left px-4 py-2 text-xs font-medium text-gray-500 uppercase">Room</th>
                      <th className="text-right px-4 py-2 text-xs font-medium text-gray-500 uppercase">Amount</th>
                      <th className="text-right px-4 py-2 text-xs font-medium text-gray-500 uppercase">Percent</th>
                      {form.distribution_method === 'manual' && <th className="w-28 px-4 py-2" />}
                      {form.distribution_method === 'percentage' && <th className="w-28 px-4 py-2" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {previewRows.map(r => (
                      <tr key={r.room_id} className="hover:bg-gray-50">
                        <td className="px-4 py-2 font-medium text-gray-700">#{r.room_number}</td>
                        <td className="px-4 py-2 text-right text-gray-700">
                          {form.distribution_method === 'manual' ? (
                            <input type="number" value={manualAmounts[r.room_id] || ''} onChange={(e) => setManualAmounts(prev => ({ ...prev, [r.room_id]: parseFloat(e.target.value) || 0 }))} className="w-24 text-right px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 outline-none" min="0" step="0.01" placeholder="0.00" />
                          ) : (
                            formatCurrency(r.amount)
                          )}
                        </td>
                        <td className="px-4 py-2 text-right text-gray-500 text-xs">
                          {form.distribution_method === 'percentage' ? (
                            <input type="number" value={manualPercentages[r.room_id] || ''} onChange={(e) => setManualPercentages(prev => ({ ...prev, [r.room_id]: parseFloat(e.target.value) || 0 }))} className="w-20 text-right px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 outline-none" min="0" max="100" step="0.01" placeholder="0" />
                          ) : (
                            <>{r.percentage}%</>
                          )}
                        </td>
                        {form.distribution_method === 'manual' && <td className="px-4 py-2 text-xs text-gray-400 text-right">RM</td>}
                        {form.distribution_method === 'percentage' && <td className="px-4 py-2 text-xs text-gray-400 text-right">%</td>}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 border-t">
                    <tr>
                      <td className="px-4 py-2 font-semibold text-gray-700 text-sm">Total</td>
                      <td className={`px-4 py-2 text-right font-semibold text-sm ${Math.abs(totalDistributed - form.total_amount) < 0.02 ? 'text-green-600' : 'text-red-600'}`}>
                        {formatCurrency(totalDistributed)}
                        <span className="text-xs font-normal text-gray-400 ml-1">/ {formatCurrency(form.total_amount)}</span>
                      </td>
                      <td className={`px-4 py-2 text-right text-xs ${form.distribution_method === 'percentage' ? (Math.abs(totalPercentage - 100) < 0.1 ? 'text-green-600 font-semibold' : 'text-red-600 font-semibold') : 'text-gray-400'}`}>
                        {form.distribution_method === 'percentage' ? <>{totalPercentage.toFixed(1)}% / 100%</> : <>{totalPercentage.toFixed(1)}%</>}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
              {!isDistributionValid && (
                <div className="bg-red-50 border-t px-4 py-2 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-red-500" />
                  <span className="text-xs text-red-600 font-medium">
                    {form.distribution_method === 'percentage'
                      ? `Percentages must total 100% (currently ${totalPercentage.toFixed(1)}%)`
                      : `Distributed amount (${formatCurrency(totalDistributed)}) must equal total (${formatCurrency(form.total_amount)})`}
                  </span>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <textarea value={form.notes} onChange={(e) => handleFormChange('notes', e.target.value)} className={inputClass} rows={2} placeholder="Optional notes..." />
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t">
            <button type="button" onClick={() => setCreateModal(false)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">Cancel</button>
            <button type="submit" disabled={saving || !canSave} className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium">
              {saving ? 'Saving...' : editing ? 'Update Bill' : 'Create Bill'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={viewModal} onClose={() => setViewModal(false)} title="Bill Details" size="lg">
        {viewBill && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Type</p>
                <p className="font-medium capitalize mt-0.5">{viewBill.utility_type === 'custom' ? viewBill.custom_name : viewBill.utility_type}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Month</p>
                <p className="font-medium mt-0.5">{viewBill.billing_month ? new Date(viewBill.billing_month).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : '-'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Apartment</p>
                <p className="font-medium mt-0.5">#{apartmentMap[viewBill.apartment_id] || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Total Amount</p>
                <p className="font-bold text-lg mt-0.5">{formatCurrency(viewBill.total_amount)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Distribution</p>
                <p className="font-medium capitalize mt-0.5">{viewBill.distribution_method}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Status</p>
                <div className="mt-1">
                  {viewBill.is_paid
                    ? <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-700"><Check className="h-3 w-3" /> Paid</span>
                    : <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700"><X className="h-3 w-3" /> Unpaid</span>}
                </div>
              </div>
            </div>

            {viewBill.notes && (
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Notes</p>
                <p className="text-sm text-gray-700">{viewBill.notes}</p>
              </div>
            )}

            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-gray-50 px-4 py-2.5 border-b">
                <h3 className="text-sm font-semibold text-gray-700">Room Distributions</h3>
              </div>
              {viewLoading ? (
                <div className="flex justify-center py-6"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" /></div>
              ) : viewDistributions.length === 0 ? (
                <p className="text-center py-6 text-gray-400 text-sm">No distributions found</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-white">
                      <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Room</th>
                      <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Amount</th>
                      <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Percent</th>
                      <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Paid</th>
                      <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">Paid Amt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {viewDistributions.map(d => (
                      <tr key={d.id} className="hover:bg-gray-50">
                        <td className="px-4 py-2.5 font-medium text-gray-700">#{roomMap[d.room_id] || '-'}</td>
                        <td className="px-4 py-2.5 text-right text-gray-700">{formatCurrency(d.amount)}</td>
                        <td className="px-4 py-2.5 text-right text-gray-500 text-xs">{d.percentage}%</td>
                        <td className="px-4 py-2.5 text-right">
                          {d.is_paid
                            ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700"><Check className="h-3 w-3" /> Paid</span>
                            : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700"><X className="h-3 w-3" /> Unpaid</span>}
                        </td>
                        <td className="px-4 py-2.5 text-right text-gray-700">{formatCurrency(d.paid_amount || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 border-t">
                    <tr>
                      <td className="px-4 py-2.5 font-semibold text-sm text-gray-700">Total</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-sm text-gray-700">{formatCurrency(viewDistributions.reduce((s, d) => s + d.amount, 0))}</td>
                      <td className="px-4 py-2.5 text-right text-xs text-gray-500">{viewDistributions.reduce((s, d) => s + d.percentage, 0).toFixed(1)}%</td>
                      <td className="px-4 py-2.5 text-right text-xs text-gray-500">{viewDistributions.filter(d => d.is_paid).length}/{viewDistributions.length}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-sm text-gray-700">{formatCurrency(viewDistributions.reduce((s, d) => s + (d.paid_amount || 0), 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button onClick={() => { setViewModal(false); openEdit(viewBill) }} className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium">
                <Edit2 className="h-4 w-4" /> Edit Bill
              </button>
              <button onClick={() => setViewModal(false)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">Close</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete Utility Bill" size="sm">
        <div className="space-y-4">
          <div className="flex items-start gap-3 bg-red-50 rounded-lg p-4">
            <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-red-800">Are you sure you want to delete this bill?</p>
              <p className="text-sm text-red-600 mt-1">
                This will permanently remove the {deleteConfirm?.utility_type === 'custom' ? deleteConfirm?.custom_name : deleteConfirm?.utility_type} bill
                {deleteConfirm?.billing_month && <>, {new Date(deleteConfirm.billing_month).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</>}
                {' '}and all its room distributions. This action cannot be undone.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">Cancel</button>
            <button onClick={handleDelete} className="px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium">Delete Bill</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
