import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import { formatCurrency } from '../lib/currency'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import toast from 'react-hot-toast'
import { Plus, Edit2, Trash2, Check, X, AlertTriangle, Home, DoorOpen, Users, DollarSign, TrendingUp, ArrowDownRight, Zap, Droplets, Wifi } from 'lucide-react'

const emptyForm = {
  building_id: '', apartment_number: '', floor_number: 1, num_rooms: 1,
  num_bathrooms: 1, has_electricity: true, has_water: true, has_internet: false,
  is_furnished: false, notes: ''
}

const occupancyBadgeClass = {
  'Fully Occupied': 'bg-green-100 text-green-700',
  'Partially Occupied': 'bg-yellow-100 text-yellow-700',
  'Available': 'bg-blue-100 text-blue-700',
  'No Rooms': 'bg-gray-100 text-gray-500'
}

export default function Apartments() {
  const { t } = useLanguage()
  const { data: buildings } = useSupabase('buildings')
  const { data: apartments, loading, insert, update, remove, refresh: refreshApartments } = useSupabase('apartments')
  const { data: rooms } = useSupabase('rooms')
  const [financials, setFinancials] = useState([])
  const [financialsLoading, setFinancialsLoading] = useState(true)
  const [buildingFilter, setBuildingFilter] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchFinancials()
  }, [])

  async function fetchFinancials() {
    setFinancialsLoading(true)
    const { data, error } = await supabase.from('apartment_financials').select('*')
    if (!error) setFinancials(data || [])
    setFinancialsLoading(false)
  }

  const buildingNames = useMemo(() => {
    const map = {}
    buildings.forEach(b => { map[b.id] = b.name })
    return map
  }, [buildings])

  const roomCountByApartment = useMemo(() => {
    const counts = {}
    rooms.forEach(r => {
      counts[r.apartment_id] = (counts[r.apartment_id] || 0) + 1
    })
    return counts
  }, [rooms])

  const financialsMap = useMemo(() => {
    const map = {}
    financials.forEach(f => { map[f.apartment_id] = f })
    return map
  }, [financials])

  const filteredApartments = useMemo(() => {
    if (!buildingFilter) return apartments
    return apartments.filter(a => a.building_id === buildingFilter)
  }, [apartments, buildingFilter])

  const stats = useMemo(() => {
    const totalApartments = filteredApartments.length
    const totalRooms = financials.reduce((sum, f) => sum + Number(f.total_rooms || 0), 0)
    const occupiedRooms = financials.reduce((sum, f) => sum + Number(f.occupied_rooms || 0), 0)
    const totalIncome = financials.reduce((sum, f) => sum + Number(f.monthly_rental_income || 0), 0)
    const totalUtilities = financials.reduce((sum, f) =>
      sum + Number(f.electricity_cost || 0) + Number(f.water_cost || 0) + Number(f.internet_cost || 0), 0)
    const totalNet = financials.reduce((sum, f) => sum + Number(f.net_income || 0), 0)
    const avgOccupancy = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0
    return { totalApartments, totalRooms, occupiedRooms, totalIncome, totalUtilities, totalNet, avgOccupancy }
  }, [filteredApartments, financials])

  function getOccupancyStatus(aptId) {
    const fin = financialsMap[aptId]
    if (!fin || Number(fin.total_rooms || 0) === 0) return 'No Rooms'
    if (Number(fin.occupied_rooms || 0) === Number(fin.total_rooms || 0)) return 'Fully Occupied'
    if (Number(fin.occupied_rooms || 0) > 0) return 'Partially Occupied'
    return 'Available'
  }

  function openAdd() {
    setEditing(null)
    setForm({ ...emptyForm, building_id: buildings[0]?.id || '' })
    setError('')
    setModalOpen(true)
  }

  function openEdit(row) {
    setEditing(row)
    setForm({
      building_id: row.building_id, apartment_number: row.apartment_number,
      floor_number: row.floor_number, num_rooms: row.num_rooms, num_bathrooms: row.num_bathrooms,
      has_electricity: row.has_electricity, has_water: row.has_water, has_internet: row.has_internet,
      is_furnished: row.is_furnished, notes: row.notes || ''
    })
    setError('')
    setModalOpen(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) {
        const existingRooms = roomCountByApartment[editing.id] || 0
        if (form.num_rooms < existingRooms) {
          setError(`Cannot reduce rooms to ${form.num_rooms} — this apartment already has ${existingRooms} room(s) configured. Remove rooms first.`)
          setSaving(false)
          return
        }
        const duplicate = apartments.find(
          a => a.building_id === form.building_id && a.apartment_number === form.apartment_number && a.id !== editing.id
        )
        if (duplicate) {
          setError(`An apartment with number "${form.apartment_number}" already exists in this building.`)
          setSaving(false)
          return
        }
        await update(editing.id, form)
        toast.success('Apartment updated successfully')
      } else {
        const duplicate = apartments.find(
          a => a.building_id === form.building_id && a.apartment_number === form.apartment_number
        )
        if (duplicate) {
          setError(`An apartment with number "${form.apartment_number}" already exists in this building.`)
          setSaving(false)
          return
        }
        await insert(form)
        toast.success('Apartment created successfully')
      }
      setModalOpen(false)
    } catch (err) {
      let msg = err.message || 'An error occurred'
      if (msg.includes('duplicate') || msg.includes('unique')) {
        msg = `An apartment with number "${form.apartment_number}" already exists in this building.`
      }
      toast.error(msg)
      setSaving(false)
      return
    }
    setSaving(false)
  }

  async function handleDelete() {
    const existingRooms = roomCountByApartment[deleteConfirm.id] || 0
    if (existingRooms > 0) {
      toast.error(`Cannot delete — this apartment has ${existingRooms} room(s). Remove all rooms first.`)
      setDeleteConfirm(null)
      return
    }
    try {
      await remove(deleteConfirm.id)
      toast.success('Apartment deleted successfully')
      setDeleteConfirm(null)
    } catch (err) {
      let msg = err.message || 'Cannot delete this apartment.'
      if (msg.includes('foreign key') || msg.includes('violates')) {
        msg = 'Cannot delete this apartment — it has associated rooms. Remove them first.'
      }
      toast.error(msg)
      setDeleteConfirm(null)
    }
  }

  function BooleanBadge({ value }) {
    return value ? <Check className="h-4 w-4 text-green-500" /> : <X className="h-4 w-4 text-red-400" />
  }

  const columns = [
    { key: 'apartment_number', label: t('apartments.apartmentNumber'), render: (v) => <span className="font-medium">#{v}</span> },
    { key: 'building_id', label: t('apartments.building'), render: (v) => buildingNames[v] || '-' },
    { key: 'floor_number', label: t('apartments.floorNumber') },
    {
      key: 'total_rooms', label: t('apartments.numberOfRooms'),
      render: (_, row) => {
        const fin = financialsMap[row.id]
        if (fin) return <span>{fin.occupied_rooms || 0} / {fin.total_rooms || 0}</span>
        return <span>{roomCountByApartment[row.id] || 0} / {row.num_rooms}</span>
      }
    },
    { key: 'num_bathrooms', label: t('apartments.bathrooms') },
    {
      key: 'status', label: 'Status',
      render: (_, row) => {
        const status = getOccupancyStatus(row.id)
        return <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${occupancyBadgeClass[status]}`}>{status}</span>
      }
    },
    {
      key: 'monthly_rental_income', label: 'Monthly Income',
      render: (_, row) => {
        const fin = financialsMap[row.id]
        return <span className="font-medium text-green-600">{formatCurrency(fin?.monthly_rental_income || 0)}</span>
      }
    },
    {
      key: 'utility_costs', label: 'Utilities',
      render: (_, row) => {
        const fin = financialsMap[row.id]
        if (!fin) return <span className="text-gray-400">-</span>
        const total = Number(fin.electricity_cost || 0) + Number(fin.water_cost || 0) + Number(fin.internet_cost || 0)
        return <span className="font-medium text-orange-500">{formatCurrency(total)}</span>
      }
    },
    {
      key: 'net_income', label: 'Net Income',
      render: (_, row) => {
        const fin = financialsMap[row.id]
        const val = Number(fin?.net_income || 0)
        return <span className={`font-medium ${val >= 0 ? 'text-blue-600' : 'text-red-500'}`}>{formatCurrency(val)}</span>
      }
    },
    {
      key: 'has_electricity', label: t('apartments.electricity'), render: (v) => <BooleanBadge value={v} />
    },
    {
      key: 'has_water', label: t('apartments.water'), render: (v) => <BooleanBadge value={v} />
    },
    {
      key: 'has_internet', label: t('apartments.internet'), render: (v) => <BooleanBadge value={v} />
    },
    {
      key: 'actions', label: t('buildings.actions'),
      render: (_, row) => (
        <div className="flex gap-2">
          <button onClick={(e) => { e.stopPropagation(); openEdit(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600"><Edit2 className="h-4 w-4" /></button>
          <button onClick={(e) => { e.stopPropagation(); setDeleteConfirm(row) }} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600"><Trash2 className="h-4 w-4" /></button>
        </div>
      )
    }
  ]

  const inputClass = "w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('apartments.title')}</h1>
          <p className="text-gray-500 text-xs sm:text-sm">{t('apartments.subtitle')}</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium whitespace-nowrap">
          <Plus className="h-4 w-4" /> {t('apartments.addApartment')}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <Home className="h-4 w-4 text-blue-500" />
            <span className="text-xs text-gray-500">{t('apartments.title')}</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-gray-800">{stats.totalApartments}</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <DoorOpen className="h-4 w-4 text-purple-500" />
            <span className="text-xs text-gray-500">Total Rooms</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-gray-800">{stats.totalRooms}</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <Users className="h-4 w-4 text-green-500" />
            <span className="text-xs text-gray-500">Occupied</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-gray-800">{stats.occupiedRooms}</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <TrendingUp className="h-4 w-4 text-indigo-500" />
            <span className="text-xs text-gray-500">{t('dashboard.occupancyRate')}</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-gray-800">{stats.avgOccupancy}%</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <DollarSign className="h-4 w-4 text-green-500" />
            <span className="text-xs text-gray-500">Monthly Income</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-green-600">{formatCurrency(stats.totalIncome)}</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <ArrowDownRight className="h-4 w-4 text-blue-500" />
            <span className="text-xs text-gray-500">Net Income</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-blue-600">{formatCurrency(stats.totalNet)}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 sm:gap-4">
        <select value={buildingFilter} onChange={(e) => setBuildingFilter(e.target.value)} className="px-3 sm:px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white">
          <option value="">All Buildings</option>
          {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>

      {loading || financialsLoading ? (
        <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>
      ) : (
        <DataTable columns={columns} data={filteredApartments} searchPlaceholder={t('apartments.searchPlaceholder')} />
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('apartments.editApartment') : t('apartments.addApartment')} size="lg">
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('apartments.building')} *</label>
              <select value={form.building_id} onChange={(e) => setForm({ ...form, building_id: e.target.value })} className={inputClass} required>
                <option value="">{t('apartments.selectBuilding')}</option>
                {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('apartments.apartmentNumber')} *</label>
              <input type="text" value={form.apartment_number} onChange={(e) => setForm({ ...form, apartment_number: e.target.value })} className={inputClass} required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('apartments.floorNumber')} *</label>
              <input type="number" value={form.floor_number} onChange={(e) => setForm({ ...form, floor_number: parseInt(e.target.value) || 1 })} className={inputClass} required min="1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('apartments.numberOfRooms')} *</label>
              <input
                type="number"
                value={form.num_rooms}
                onChange={(e) => setForm({ ...form, num_rooms: parseInt(e.target.value) || 1 })}
                className={inputClass}
                required
                min={editing ? (roomCountByApartment[editing.id] || 1) : 1}
              />
              {editing && (
                <p className="text-xs text-gray-400 mt-1">
                  {roomCountByApartment[editing.id] || 0} room(s) currently configured — minimum {roomCountByApartment[editing.id] || 1}
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('apartments.bathrooms')} *</label>
              <input type="number" value={form.num_bathrooms} onChange={(e) => setForm({ ...form, num_bathrooms: parseInt(e.target.value) || 1 })} className={inputClass} required min="0" />
            </div>
          </div>
          <div className="flex flex-wrap gap-6">
            {[
              { key: 'has_electricity', label: t('apartments.electricity') },
              { key: 'has_water', label: t('apartments.water') },
              { key: 'has_internet', label: t('apartments.internet') },
              { key: 'is_furnished', label: t('apartments.furnished') }
            ].map(opt => (
              <label key={opt.key} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form[opt.key]} onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                <span className="text-sm text-gray-700">{opt.label}</span>
              </label>
            ))}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.notes')}</label>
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

      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title={t('apartments.deleteApartment')} size="sm">
        {(() => {
          const existingRooms = roomCountByApartment[deleteConfirm?.id] || 0
          if (existingRooms > 0) {
            return (
              <div>
                <div className="flex items-start gap-2 p-3 bg-yellow-50 border border-yellow-200 rounded-lg mb-4">
                  <AlertTriangle className="h-5 w-5 text-yellow-500 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-yellow-700">Cannot delete this apartment</p>
                    <p className="text-xs text-yellow-600 mt-1">It has {existingRooms} room(s) configured. Remove all rooms first.</p>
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
              <p className="text-gray-600 mb-2">{t('apartments.deleteConfirm')}</p>
              <p className="text-gray-400 text-sm mb-6">This action cannot be undone.</p>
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
