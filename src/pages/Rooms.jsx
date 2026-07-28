import { useState, useMemo } from 'react'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import { Plus, Edit2, Trash2, AlertTriangle, LayoutGrid, List, Home, Building2, Wrench, Eye } from 'lucide-react'
import { formatCurrency } from '../lib/currency'
import toast from 'react-hot-toast'

const emptyForm = { apartment_id: '', room_number: '', room_type: 'medium', room_size: '', monthly_rent: 0, status: 'available', notes: '' }

const statusConfig = {
  available: { color: 'bg-green-100 text-green-700 border-green-200', dot: 'bg-green-500', key: 'available' },
  occupied: { color: 'bg-red-100 text-red-700 border-red-200', dot: 'bg-red-500', key: 'occupied' },
  reserved: { color: 'bg-yellow-100 text-yellow-700 border-yellow-200', dot: 'bg-yellow-500', key: 'reserved' },
  maintenance: { color: 'bg-gray-100 text-gray-700 border-gray-200', dot: 'bg-gray-500', key: 'maintenance' }
}

export default function Rooms() {
  const { t } = useLanguage()
  const { data: buildings } = useSupabase('buildings')
  const { data: allApartments } = useSupabase('apartments')
  const { data: rooms, loading, insert, update, remove } = useSupabase('rooms')
  const { data: contracts } = useSupabase('contracts')

  const [buildingFilter, setBuildingFilter] = useState('')
  const [apartmentFilter, setApartmentFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [viewMode, setViewMode] = useState('table')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)

  const apartmentMap = useMemo(() => {
    const map = {}
    allApartments.forEach(a => { map[a.id] = a.apartment_number })
    return map
  }, [allApartments])

  const apartmentRoomCounts = useMemo(() => {
    const counts = {}
    rooms.forEach(r => {
      counts[r.apartment_id] = (counts[r.apartment_id] || 0) + 1
    })
    return counts
  }, [rooms])

  const activeContracts = useMemo(() => {
    return contracts?.filter(c => c.status === 'active') || []
  }, [contracts])

  const isOccupied = (roomId) => activeContracts.some(c => c.room_id === roomId)

  const apartments = useMemo(() => {
    let list = allApartments
    if (buildingFilter) list = list.filter(a => a.building_id === buildingFilter)
    return list
  }, [allApartments, buildingFilter])

  const filteredRooms = useMemo(() => {
    let list = rooms
    if (buildingFilter) {
      const aptIds = apartments.map(a => a.id)
      list = list.filter(r => aptIds.includes(r.apartment_id))
    }
    if (apartmentFilter) list = list.filter(r => r.apartment_id === apartmentFilter)
    if (statusFilter) list = list.filter(r => r.status === statusFilter)
    return list
  }, [rooms, apartments, buildingFilter, apartmentFilter, statusFilter])

  const statusCounts = useMemo(() => {
    const base = buildingFilter
      ? rooms.filter(r => apartments.some(a => a.id === r.apartment_id))
      : rooms
    return {
      all: base.length,
      available: base.filter(r => r.status === 'available').length,
      occupied: base.filter(r => r.status === 'occupied').length,
      reserved: base.filter(r => r.status === 'reserved').length,
      maintenance: base.filter(r => r.status === 'maintenance').length
    }
  }, [rooms, apartments, buildingFilter])

  const stats = useMemo(() => {
    const total = rooms.length
    const occupied = rooms.filter(r => r.status === 'occupied').length
    const available = rooms.filter(r => r.status === 'available').length
    const maintenance = rooms.filter(r => r.status === 'maintenance').length
    const rate = total > 0 ? Math.round((occupied / total) * 100) : 0
    return { total, occupied, available, maintenance, rate }
  }, [rooms])

  function openAdd() {
    setEditing(null)
    setForm(emptyForm)
    setModalOpen(true)
  }

  function openEdit(row) {
    const hasActive = isOccupied(row.id)
    setEditing(row)
    setForm({
      apartment_id: row.apartment_id,
      room_number: row.room_number,
      room_type: row.room_type,
      room_size: row.room_size || '',
      monthly_rent: row.monthly_rent,
      status: hasActive ? 'occupied' : row.status,
      notes: row.notes || ''
    })
    setModalOpen(true)
  }

  async function handleSave(e) {
    e.preventDefault()

    if (!editing) {
      const apt = allApartments.find(a => a.id === form.apartment_id)
      if (apt) {
        const currentCount = apartmentRoomCounts[form.apartment_id] || 0
        if (currentCount >= apt.num_rooms) {
          toast.error(`Apartment #${apt.apartment_number} is full (${apt.num_rooms}/${apt.num_rooms} rooms)`)
          return
        }
      }

      const duplicate = rooms.find(r => r.apartment_id === form.apartment_id && r.room_number === form.room_number)
      if (duplicate) {
        toast.error(`Room "${form.room_number}" already exists in this apartment`)
        return
      }
    }

    if (editing && form.status === 'occupied' && !isOccupied(editing.id)) {
      toast.error('Cannot mark as occupied — no active contract. Status updates automatically.')
      return
    }

    if (editing && form.status === 'available' && isOccupied(editing.id)) {
      toast.error('Cannot mark as available — active contract exists. Status is auto-managed.')
      return
    }

    setSaving(true)
    try {
      if (editing) {
        await update(editing.id, { status: form.status, notes: form.notes, monthly_rent: form.monthly_rent })
        toast.success('Room updated')
      } else {
        await insert(form)
        toast.success('Room created')
      }
      setModalOpen(false)
    } catch (err) {
      toast.error(err.message || 'An error occurred')
    }
    setSaving(false)
  }

  async function handleDelete() {
    if (isOccupied(deleteConfirm.id)) {
      toast.error('Cannot delete an occupied room. Terminate the contract first.')
      setDeleteConfirm(null)
      return
    }
    try {
      await remove(deleteConfirm.id)
      toast.success('Room deleted')
      setDeleteConfirm(null)
    } catch (err) {
      toast.error(err.message || 'Cannot delete this room')
      setDeleteConfirm(null)
    }
  }

  function handleStatusChange(room, newStatus) {
    if (newStatus === 'occupied' && !isOccupied(room.id)) {
      toast.error('Cannot set occupied manually — needs an active contract')
      return
    }
    if (newStatus === 'available' && isOccupied(room.id)) {
      toast.error('Cannot set available — room has an active contract')
      return
    }
    update(room.id, { status: newStatus }).then(() => {
      toast.success(`Room marked as ${newStatus}`)
    }).catch(() => toast.error('Failed to update status'))
  }

  const roomTypeLabels = { master: t('rooms.master'), medium: t('rooms.medium'), small: t('rooms.small') }
  const statusLabels = { available: t('rooms.available'), occupied: t('rooms.occupied'), reserved: t('rooms.reserved'), maintenance: t('rooms.maintenance') }
  const statusTabs = [
    { key: '', label: 'All' },
    { key: 'available', label: 'Available' },
    { key: 'occupied', label: 'Occupied' },
    { key: 'reserved', label: 'Reserved' },
    { key: 'maintenance', label: 'Maintenance' }
  ]

  const columns = [
    { key: 'room_number', label: t('rooms.roomNumber'), render: (v) => <span className="font-medium text-gray-900">{v}</span> },
    { key: 'apartment_id', label: t('rooms.apartment'), render: (v) => '#' + (apartmentMap[v] || '-') },
    { key: 'room_type', label: t('rooms.roomType'), render: (v) => roomTypeLabels[v] || v },
    { key: 'room_size', label: t('rooms.roomSize'), render: (v) => v || '-' },
    { key: 'monthly_rent', label: t('rooms.monthlyRent'), render: (v) => <span className="font-medium">{formatCurrency(v)}</span> },
    {
      key: 'status', label: t('rooms.status'),
      render: (v, row) => {
        const cfg = statusConfig[v] || statusConfig.available
        const occupied = isOccupied(row.id)
        return (
          <select
            value={occupied ? 'occupied' : v}
            onChange={(e) => handleStatusChange(row, e.target.value)}
            disabled={occupied}
            className={`text-xs font-medium px-2 py-1 rounded-full border cursor-pointer outline-none ${cfg.color} ${occupied ? 'cursor-not-allowed opacity-70' : ''}`}
          >
            <option value="available">{statusLabels.available}</option>
            <option value="occupied">{statusLabels.occupied}</option>
            <option value="reserved">{statusLabels.reserved}</option>
            <option value="maintenance">{statusLabels.maintenance}</option>
          </select>
        )
      }
    },
    {
      key: 'actions', label: t('buildings.actions'),
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); openEdit(row) }} className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600" title="Edit">
            <Edit2 className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); setDeleteConfirm(row) }}
            disabled={isOccupied(row.id)}
            className={`p-1.5 rounded-lg ${isOccupied(row.id) ? 'text-gray-300 cursor-not-allowed' : 'hover:bg-red-50 text-red-600'}`}
            title={isOccupied(row.id) ? 'Occupied — cannot delete' : 'Delete'}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )
    }
  ]

  const inputClass = "w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('rooms.title')}</h1>
          <p className="text-gray-500 text-xs sm:text-sm">{t('rooms.subtitle')}</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 text-sm font-medium whitespace-nowrap">
          <Plus className="h-4 w-4" /> {t('rooms.addRoom')}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { icon: <Home className="h-4 w-4" />, label: 'Total Rooms', value: stats.total, bg: 'bg-blue-50', text: 'text-blue-700', iconColor: 'text-blue-500' },
          { icon: <Building2 className="h-4 w-4" />, label: 'Occupied', value: stats.occupied, bg: 'bg-red-50', text: 'text-red-700', iconColor: 'text-red-500' },
          { icon: <Eye className="h-4 w-4" />, label: 'Available', value: stats.available, bg: 'bg-green-50', text: 'text-green-700', iconColor: 'text-green-500' },
          { icon: <Wrench className="h-4 w-4" />, label: 'Maintenance', value: stats.maintenance, bg: 'bg-gray-50', text: 'text-gray-700', iconColor: 'text-gray-500' },
          { icon: <LayoutGrid className="h-4 w-4" />, label: 'Occupancy Rate', value: `${stats.rate}%`, bg: 'bg-purple-50', text: 'text-purple-700', iconColor: 'text-purple-500' }
        ].map((s, i) => (
          <div key={i} className={`${s.bg} rounded-xl p-3 sm:p-4 border border-gray-100`}>
            <div className="flex items-center gap-2 mb-1">
              <span className={s.iconColor}>{s.icon}</span>
              <span className="text-xs text-gray-500 font-medium">{s.label}</span>
            </div>
            <p className={`text-xl sm:text-2xl font-bold ${s.text}`}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 sm:gap-4">
        <select
          value={buildingFilter}
          onChange={(e) => { setBuildingFilter(e.target.value); setApartmentFilter('') }}
          className="px-3 sm:px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white"
        >
          <option value="">{t('rooms.allBuildings')}</option>
          {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select
          value={apartmentFilter}
          onChange={(e) => setApartmentFilter(e.target.value)}
          className="px-3 sm:px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white"
        >
          <option value="">All Apartments</option>
          {apartments.map(a => (
            <option key={a.id} value={a.id}>
              #{a.apartment_number} ({apartmentRoomCounts[a.id] || 0}/{a.num_rooms})
            </option>
          ))}
        </select>
        <div className="flex items-center bg-white border border-gray-300 rounded-lg overflow-hidden">
          <button
            onClick={() => setViewMode('table')}
            className={`p-2 ${viewMode === 'table' ? 'bg-blue-50 text-blue-600' : 'text-gray-400 hover:text-gray-600'}`}
            title="Table view"
          >
            <List className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode('grid')}
            className={`p-2 ${viewMode === 'grid' ? 'bg-blue-50 text-blue-600' : 'text-gray-400 hover:text-gray-600'}`}
            title="Grid view"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {statusTabs.map(tab => {
          const count = tab.key === '' ? statusCounts.all : (statusCounts[tab.key] || 0)
          const active = statusFilter === tab.key
          return (
            <button
              key={tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              {tab.label}
              <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                active ? 'bg-blue-500 text-blue-100' : 'bg-gray-100 text-gray-500'
              }`}>
                {count}
              </span>
            </button>
          )
        })}
      </div>

      {loading ? (
        <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>
      ) : viewMode === 'table' ? (
        <DataTable columns={columns} data={filteredRooms} searchPlaceholder={t('rooms.searchPlaceholder')} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {filteredRooms.length === 0 ? (
            <div className="col-span-full text-center py-12 text-gray-400">{t('common.noData')}</div>
          ) : (
            filteredRooms.map(room => {
              const cfg = statusConfig[room.status] || statusConfig.available
              const occupied = isOccupied(room.id)
              return (
                <div key={room.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 hover:shadow-md transition-shadow">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="text-lg font-bold text-gray-900">{room.room_number}</h3>
                      <p className="text-xs text-gray-500">Apt #{apartmentMap[room.apartment_id] || '—'}</p>
                    </div>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${cfg.color}`}>
                      {occupied ? 'Occupied' : statusLabels[room.status]}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs text-gray-500 mb-3">
                    <div className="flex justify-between">
                      <span>Type</span>
                      <span className="text-gray-700 font-medium">{roomTypeLabels[room.room_type]}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Size</span>
                      <span className="text-gray-700 font-medium">{room.room_size || '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Monthly Rent</span>
                      <span className="text-gray-900 font-bold">{formatCurrency(room.monthly_rent)}</span>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-3 border-t border-gray-100">
                    <button onClick={() => openEdit(room)} className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-lg transition-colors">
                      <Edit2 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => setDeleteConfirm(room)}
                      disabled={occupied}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                        occupied ? 'text-gray-300 cursor-not-allowed' : 'text-red-600 hover:bg-red-50'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('rooms.editRoom') : t('rooms.addRoom')}>
        <form onSubmit={handleSave} className="space-y-4">
          {!editing && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('rooms.apartment')} *</label>
              <select value={form.apartment_id} onChange={(e) => setForm({ ...form, apartment_id: e.target.value })} className={inputClass} required>
                <option value="">{t('apartments.selectApartment')}</option>
                {apartments.map(a => {
                  const count = apartmentRoomCounts[a.id] || 0
                  const isFull = count >= a.num_rooms
                  return (
                    <option key={a.id} value={a.id} disabled={isFull}>
                      #{a.apartment_number} ({count}/{a.num_rooms} rooms){isFull ? ' — FULL' : ''}
                    </option>
                  )
                })}
              </select>
              {form.apartment_id && (
                <p className="text-xs text-gray-400 mt-1">
                  {apartmentRoomCounts[form.apartment_id] || 0} / {allApartments.find(a => a.id === form.apartment_id)?.num_rooms || 0} rooms configured
                </p>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('rooms.roomNumber')} *</label>
              <input type="text" value={form.room_number} onChange={(e) => setForm({ ...form, room_number: e.target.value })} className={inputClass} required disabled={!!editing} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('rooms.roomType')} *</label>
              <select value={form.room_type} onChange={(e) => setForm({ ...form, room_type: e.target.value })} className={inputClass} required disabled={!!editing}>
                <option value="master">{t('rooms.master')}</option>
                <option value="medium">{t('rooms.medium')}</option>
                <option value="small">{t('rooms.small')}</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('rooms.roomSize')}</label>
              <input type="text" value={form.room_size} onChange={(e) => setForm({ ...form, room_size: e.target.value })} className={inputClass} placeholder={t('rooms.sizePlaceholder')} disabled={!!editing} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('rooms.monthlyRent')} *</label>
              <input type="number" value={form.monthly_rent} onChange={(e) => setForm({ ...form, monthly_rent: parseFloat(e.target.value) || 0 })} className={inputClass} required min="0" step="0.01" />
            </div>
          </div>
          {editing && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('rooms.status')} *</label>
              <select
                value={isOccupied(editing.id) ? 'occupied' : form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className={inputClass}
                required
                disabled={isOccupied(editing.id)}
              >
                <option value="available">{t('rooms.available')}</option>
                <option value="occupied">{t('rooms.occupied')}</option>
                <option value="reserved">{t('rooms.reserved')}</option>
                <option value="maintenance">{t('rooms.maintenance')}</option>
              </select>
              <p className="text-xs text-gray-400 mt-1">
                {isOccupied(editing.id)
                  ? 'Auto-set to Occupied by active contract'
                  : 'Available / Occupied managed by contracts'}
              </p>
            </div>
          )}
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

      <Modal isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title={t('rooms.deleteRoom')} size="sm">
        {isOccupied(deleteConfirm?.id) ? (
          <div>
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg mb-4">
              <AlertTriangle className="h-5 w-5 text-red-500 shrink-0" />
              <p className="text-sm text-red-700">This room is occupied and cannot be deleted. Terminate the active contract first.</p>
            </div>
            <div className="flex justify-end">
              <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
            </div>
          </div>
        ) : (
          <div>
            <p className="text-gray-600 mb-6">Are you sure you want to delete room <strong>{deleteConfirm?.room_number}</strong>? This action cannot be undone.</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 text-sm">{t('buildings.cancel')}</button>
              <button onClick={handleDelete} className="px-4 py-2.5 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium">{t('buildings.delete')}</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
