import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import { formatCurrency } from '../lib/currency'
import toast from 'react-hot-toast'
import { Plus, Edit2, Trash2, AlertTriangle, Building2, Home, DoorOpen, DollarSign, TrendingUp, ArrowLeft, Eye } from 'lucide-react'

const emptyBuilding = { name: '', address: '', city: '', notes: '' }

export default function Buildings() {
  const { t } = useLanguage()
  const { data: buildings, loading, insert, update, remove } = useSupabase('buildings')
  const { data: apartments } = useSupabase('apartments')
  const { data: rooms } = useSupabase('rooms')
  const [financials, setFinancials] = useState([])
  const [financialsLoading, setFinancialsLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyBuilding)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [error, setError] = useState('')
  const [selectedBuilding, setSelectedBuilding] = useState(null)

  useEffect(() => {
    fetchFinancials()
  }, [])

  async function fetchFinancials() {
    setFinancialsLoading(true)
    const { data, error } = await supabase.from('building_financials').select('*')
    if (!error) setFinancials(data || [])
    setFinancialsLoading(false)
  }

  const financialsMap = useMemo(() => {
    const map = {}
    financials.forEach(f => { map[f.building_id] = f })
    return map
  }, [financials])

  const apartmentCountByBuilding = useMemo(() => {
    const counts = {}
    apartments.forEach(a => {
      counts[a.building_id] = (counts[a.building_id] || 0) + 1
    })
    return counts
  }, [apartments])

  const roomCountByBuilding = useMemo(() => {
    const counts = {}
    apartments.forEach(apt => {
      const aptRooms = rooms.filter(r => r.apartment_id === apt.id)
      counts[apt.building_id] = (counts[apt.building_id] || 0) + aptRooms.length
    })
    return counts
  }, [apartments, rooms])

  const selectedBuildingApartments = useMemo(() => {
    if (!selectedBuilding) return []
    return apartments.filter(a => a.building_id === selectedBuilding.id)
  }, [apartments, selectedBuilding])

  const selectedBuildingRooms = useMemo(() => {
    if (!selectedBuilding) return []
    const aptIds = apartments.filter(a => a.building_id === selectedBuilding.id).map(a => a.id)
    return rooms.filter(r => aptIds.includes(r.apartment_id))
  }, [apartments, rooms, selectedBuilding])

  const stats = useMemo(() => {
    const totalBuildings = buildings.length
    const totalApartments = apartments.length
    const totalRooms = rooms.length
    const occupiedRooms = rooms.filter(r => r.status === 'occupied').length
    const occupancyRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0
    const totalRevenue = financials.reduce((sum, f) => sum + Number(f.monthly_revenue || 0), 0)
    const totalOutstanding = financials.reduce((sum, f) => sum + Number(f.outstanding_payments || 0), 0)
    return { totalBuildings, totalApartments, totalRooms, occupancyRate, totalRevenue, totalOutstanding }
  }, [buildings, apartments, rooms, financials])

  function openAdd() {
    setEditing(null)
    setForm(emptyBuilding)
    setError('')
    setModalOpen(true)
  }

  function openEdit(b) {
    setEditing(b)
    setForm({ name: b.name, address: b.address, city: b.city, notes: b.notes || '' })
    setError('')
    setModalOpen(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) {
        await update(editing.id, form)
        toast.success('Building updated successfully')
      } else {
        await insert(form)
        toast.success('Building created successfully')
      }
      setModalOpen(false)
    } catch (err) {
      toast.error(err.message || 'Failed to save building')
      setSaving(false)
      return
    }
    setSaving(false)
  }

  async function handleDelete() {
    const aptCount = apartmentCountByBuilding[deleteConfirm.id] || 0
    if (aptCount > 0) {
      toast.error(`Cannot delete "${deleteConfirm.name}" — it has ${aptCount} apartment(s). Remove all apartments first.`)
      setDeleteConfirm(null)
      return
    }
    try {
      await remove(deleteConfirm.id)
      toast.success('Building deleted successfully')
      setDeleteConfirm(null)
    } catch (err) {
      toast.error(err.message || 'Cannot delete this building.')
      setDeleteConfirm(null)
    }
  }

  const statusColors = {
    available: 'bg-green-100 text-green-700',
    occupied: 'bg-red-100 text-red-700',
    reserved: 'bg-yellow-100 text-yellow-700',
    maintenance: 'bg-gray-100 text-gray-700'
  }

  if (selectedBuilding) {
    const fin = financialsMap[selectedBuilding.id] || {}
    const aptCount = apartmentCountByBuilding[selectedBuilding.id] || 0
    const rmCount = roomCountByBuilding[selectedBuilding.id] || 0
    const occupied = selectedBuildingRooms.filter(r => r.status === 'occupied').length
    const available = selectedBuildingRooms.filter(r => r.status === 'available').length
    const occRate = rmCount > 0 ? Math.round((occupied / rmCount) * 100) : 0

    const roomColumns = [
      { key: 'room_number', label: t('rooms.roomNumber'), render: (v) => <span className="font-medium">{v}</span> },
      { key: 'status', label: t('rooms.status'), render: (v) => <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColors[v] || ''}`}>{v}</span> },
      { key: 'monthly_rent', label: t('rooms.monthlyRent'), render: (v) => <span className="font-medium">{formatCurrency(v)}</span> },
      { key: 'room_type', label: t('rooms.roomType'), render: (v) => v || '-' },
      { key: 'room_size', label: t('rooms.roomSize'), render: (v) => v || '-' }
    ]

    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setSelectedBuilding(null)} className="p-2 hover:bg-gray-100 rounded-lg">
              <ArrowLeft className="h-5 w-5 text-gray-600" />
            </button>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{selectedBuilding.name}</h1>
              <p className="text-gray-500 text-xs sm:text-sm">{selectedBuilding.address}, {selectedBuilding.city}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => { openEdit(selectedBuilding) }} className="flex items-center gap-2 px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm font-medium">
              <Edit2 className="h-4 w-4" /> {t('buildings.editBuilding')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
          <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-1">
              <Home className="h-4 w-4 text-blue-500" />
              <span className="text-xs text-gray-500">{t('buildings.apartments') || 'Apartments'}</span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-gray-800">{aptCount}</p>
          </div>
          <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-1">
              <DoorOpen className="h-4 w-4 text-purple-500" />
              <span className="text-xs text-gray-500">{t('buildings.totalRooms') || 'Total Rooms'}</span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-gray-800">{rmCount}</p>
          </div>
          <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-1">
              <DoorOpen className="h-4 w-4 text-green-500" />
              <span className="text-xs text-gray-500">{t('buildings.occupied') || 'Occupied'}</span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-gray-800">{occupied}</p>
          </div>
          <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-1">
              <DoorOpen className="h-4 w-4 text-yellow-500" />
              <span className="text-xs text-gray-500">{t('buildings.available') || 'Available'}</span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-gray-800">{available}</p>
          </div>
          <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="h-4 w-4 text-indigo-500" />
              <span className="text-xs text-gray-500">{t('dashboard.occupancyRate')}</span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-gray-800">{occRate}%</p>
          </div>
          <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
            <div className="flex items-center gap-2 mb-1">
              <DollarSign className="h-4 w-4 text-green-500" />
              <span className="text-xs text-gray-500">{t('buildings.revenue') || 'Revenue'}</span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-green-600">{formatCurrency(fin.monthly_revenue || 0)}</p>
          </div>
        </div>

        {selectedBuilding.notes && (
          <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
            <p className="text-xs text-gray-500 mb-1">{t('buildings.notes')}</p>
            <p className="text-sm text-gray-700">{selectedBuilding.notes}</p>
          </div>
        )}

        <div>
          <h2 className="text-base sm:text-lg font-semibold text-gray-800 mb-2">{t('buildings.apartments') || 'Apartments'}</h2>
          {selectedBuildingApartments.length === 0 ? (
            <div className="bg-white rounded-xl p-8 shadow-sm border border-gray-100 text-center text-gray-400">
              {t('common.noData')}
            </div>
          ) : (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 flex flex-col">
              <div className="overflow-x-auto -mx-px">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="text-start text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 sm:px-6 py-3">{t('apartments.apartmentNumber')}</th>
                      <th className="text-start text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 sm:px-6 py-3">{t('apartments.floorNumber')}</th>
                      <th className="text-start text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 sm:px-6 py-3">{t('apartments.numberOfRooms')}</th>
                      <th className="text-start text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 sm:px-6 py-3">{t('apartments.bathrooms')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {selectedBuildingApartments.map(apt => (
                      <tr key={apt.id} className="hover:bg-gray-50">
                        <td className="px-4 sm:px-6 py-3 font-medium text-gray-800">#{apt.apartment_number}</td>
                        <td className="px-4 sm:px-6 py-3 text-gray-600">{apt.floor_number}</td>
                        <td className="px-4 sm:px-6 py-3 text-gray-600">{apt.num_rooms}</td>
                        <td className="px-4 sm:px-6 py-3 text-gray-600">{apt.num_bathrooms}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {selectedBuildingRooms.length > 0 && (
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-gray-800 mb-2">{t('rooms.title')}</h2>
            <DataTable columns={roomColumns} data={selectedBuildingRooms} searchPlaceholder={t('rooms.searchPlaceholder')} />
          </div>
        )}

        <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('buildings.editBuilding') : t('buildings.addBuilding')}>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.buildingName')} *</label>
              <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.address')} *</label>
              <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.city')} *</label>
              <input type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.notes')}</label>
              <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" rows={3} />
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
              <button type="submit" disabled={saving} className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm font-medium">
                {saving ? t('buildings.saving') : editing ? t('buildings.update') : t('buildings.create')}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    )
  }

  const buildingColumns = [
    { key: 'name', label: t('buildings.buildingName'), render: (v) => <span className="font-medium text-gray-800">{v}</span> },
    { key: 'address', label: t('buildings.address') },
    { key: 'city', label: t('buildings.city') },
    {
      key: 'apartments_count', label: t('buildings.apartments') || 'Apts',
      render: (_, row) => {
        const fin = financialsMap[row.id] || {}
        return <span className="font-medium">{fin.total_apartments || apartmentCountByBuilding[row.id] || 0}</span>
      }
    },
    {
      key: 'rooms_count', label: t('buildings.rooms') || 'Rooms',
      render: (_, row) => {
        const fin = financialsMap[row.id] || {}
        return <span>{fin.total_rooms || roomCountByBuilding[row.id] || 0}</span>
      }
    },
    {
      key: 'occupancy', label: t('dashboard.occupancyRate'),
      render: (_, row) => {
        const fin = financialsMap[row.id] || {}
        const rate = fin.occupancy_rate ? Math.round(Number(fin.occupancy_rate)) : 0
        const color = rate >= 80 ? 'text-green-600' : rate >= 50 ? 'text-yellow-600' : 'text-red-500'
        return <span className={`font-medium ${color}`}>{rate}%</span>
      }
    },
    {
      key: 'revenue', label: t('buildings.revenue') || 'Revenue',
      render: (_, row) => {
        const fin = financialsMap[row.id] || {}
        return <span className="font-medium text-green-600">{formatCurrency(fin.monthly_revenue || 0)}</span>
      }
    },
    {
      key: 'outstanding', label: t('buildings.outstanding') || 'Outstanding',
      render: (_, row) => {
        const fin = financialsMap[row.id] || {}
        const val = Number(fin.outstanding_payments || 0)
        return <span className={`font-medium ${val > 0 ? 'text-red-500' : 'text-gray-500'}`}>{formatCurrency(val)}</span>
      }
    },
    {
      key: 'actions', label: t('buildings.actions'),
      render: (_, row) => (
        <div className="flex gap-2">
          <button onClick={(e) => { e.stopPropagation(); setSelectedBuilding(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600" title="View details">
            <Eye className="h-4 w-4" />
          </button>
          <button onClick={(e) => { e.stopPropagation(); openEdit(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600">
            <Edit2 className="h-4 w-4" />
          </button>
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('buildings.title')}</h1>
          <p className="text-gray-500 text-xs sm:text-sm">{t('buildings.subtitle')}</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium whitespace-nowrap">
          <Plus className="h-4 w-4" /> {t('buildings.addBuilding')}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <Building2 className="h-4 w-4 text-blue-500" />
            <span className="text-xs text-gray-500">{t('dashboard.totalBuildings')}</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-gray-800">{stats.totalBuildings}</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <Home className="h-4 w-4 text-indigo-500" />
            <span className="text-xs text-gray-500">{t('dashboard.totalApartments')}</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-gray-800">{stats.totalApartments}</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <DoorOpen className="h-4 w-4 text-purple-500" />
            <span className="text-xs text-gray-500">{t('dashboard.totalRooms')}</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-gray-800">{stats.totalRooms}</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <TrendingUp className="h-4 w-4 text-green-500" />
            <span className="text-xs text-gray-500">{t('dashboard.occupancyRate')}</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-gray-800">{stats.occupancyRate}%</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <DollarSign className="h-4 w-4 text-green-500" />
            <span className="text-xs text-gray-500">{t('buildings.revenue') || 'Revenue'}</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-green-600">{formatCurrency(stats.totalRevenue)}</p>
        </div>
        <div className="bg-white rounded-xl p-3 sm:p-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="h-4 w-4 text-red-500" />
            <span className="text-xs text-gray-500">{t('buildings.outstanding') || 'Outstanding'}</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-red-500">{formatCurrency(stats.totalOutstanding)}</p>
        </div>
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
        <DataTable columns={buildingColumns} data={buildings} searchPlaceholder={t('buildings.searchPlaceholder')} />
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('buildings.editBuilding') : t('buildings.addBuilding')}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.buildingName')} *</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.address')} *</label>
            <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('buildings.city')} *</label>
            <input type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputClass} required />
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

      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title={t('buildings.deleteBuilding')} size="sm">
        {(() => {
          const aptCount = apartmentCountByBuilding[deleteConfirm?.id] || 0
          if (aptCount > 0) {
            return (
              <div>
                <div className="flex items-start gap-2 p-3 bg-yellow-50 border border-yellow-200 rounded-lg mb-4">
                  <AlertTriangle className="h-5 w-5 text-yellow-500 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-yellow-700">Cannot delete this building</p>
                    <p className="text-xs text-yellow-600 mt-1">It has {aptCount} apartment(s). Remove all apartments first.</p>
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
              <p className="text-gray-600 mb-2">{t('buildings.deleteConfirm')} <strong>{deleteConfirm?.name}</strong>?</p>
              <p className="text-gray-400 text-sm mb-6">{t('buildings.deleteWarning')}</p>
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
