import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, ArrowLeft, Building2, DollarSign, DoorOpen, Edit2, Eye, Home, Plus, Trash2, TrendingUp } from 'lucide-react'
import { useFinancials } from '../hooks/useFinancials'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, DeleteDialog, Field, Form, IconButton, Input, PageHeader, Textarea } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { tx } from '../lib/i18n'
import { ROOM_TYPES } from '../lib/labels'
import { sumBy } from '../lib/payments'

function BuildingForm({ building, insert, update, onClose }) {
  const { t } = useLanguage()
  const [form, setForm] = useState({
    name: building?.name || '', address: building?.address || '', city: building?.city || '', notes: building?.notes || ''
  })
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) })
  return (
    <Form submitLabel={tx(building ? 'Save' : 'Create')} onCancel={onClose} onSubmit={async () => {
      await (building ? update(building.id, form) : insert(form))
      toast.success(tx(building ? 'Building updated' : 'Building created'))
      onClose()
    }}>
      <Field label={t('buildings.buildingName')} required><Input {...bind('name')} required /></Field>
      <Field label={t('buildings.address')} required><Input {...bind('address')} required /></Field>
      <Field label={t('buildings.city')} required><Input {...bind('city')} required /></Field>
      <Field label={t('buildings.notes')}><Textarea {...bind('notes')} /></Field>
    </Form>
  )
}

const rate = (occupied, total) => `${total ? Math.round((occupied / total) * 100) : 0}%`

function BuildingDetails({ building, apartments, rooms, figures, onBack, onEdit }) {
  const { t, isRTL } = useLanguage()
  const occupied = rooms.filter(r => r.status === 'occupied').length
  const apartmentNumber = Object.fromEntries(apartments.map(a => [a.id, a.apartment_number]))
  const roomCount = id => rooms.filter(r => r.apartment_id === id).length

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label={tx('Back')} className="p-2 hover:bg-gray-100 rounded-lg">
          <ArrowLeft className={`h-5 w-5 text-gray-600 ${isRTL ? 'rotate-180' : ''}`} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{building.name}</h1>
          <p className="text-gray-500 text-xs sm:text-sm">{building.address}, {building.city}</p>
        </div>
        <Button variant="secondary" icon={Edit2} onClick={onEdit}>{tx('Edit')}</Button>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard icon={Home} label={t('nav.apartments')} value={apartments.length} color="blue" />
        <StatCard icon={DoorOpen} label={tx('Occupied rooms')} value={`${occupied} / ${rooms.length}`} color="purple" />
        <StatCard icon={TrendingUp} label={t('dashboard.occupancyRate')} value={rate(occupied, rooms.length)} color="indigo" />
        <StatCard icon={DollarSign} label={tx('Monthly rent')} value={formatCurrency(figures?.monthly_revenue)} color="green" />
        <StatCard icon={AlertTriangle} label={tx('Due now')} value={formatCurrency(figures?.outstanding_payments)} color="red" />
        <StatCard icon={DollarSign} label={tx('Net after utilities')} value={formatCurrency(figures?.net_income)} color="blue" />
      </div>
      {building.notes && <p className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 text-sm text-gray-700 whitespace-pre-line">{building.notes}</p>}
      <h2 className="text-lg font-semibold text-gray-800">{t('nav.apartments')}</h2>
      <DataTable data={apartments} searchPlaceholder={t('apartments.searchPlaceholder')} columns={[
        { key: 'apartment_number', label: t('apartments.apartmentNumber') },
        { key: 'floor_number', label: t('apartments.floorNumber') },
        { key: 'num_rooms', label: t('apartments.numberOfRooms'), render: (v, r) => `${roomCount(r.id)} / ${v}` },
        { key: 'num_bathrooms', label: t('apartments.bathrooms') }
      ]} />
      <h2 className="text-lg font-semibold text-gray-800">{t('nav.rooms')}</h2>
      <DataTable data={rooms} searchPlaceholder={t('rooms.searchPlaceholder')} columns={[
        { key: 'room_number', label: t('rooms.roomNumber') },
        { key: 'apartment_id', label: t('rooms.apartment'), searchValue: r => apartmentNumber[r.apartment_id], render: v => apartmentNumber[v] },
        { key: 'room_type', label: t('rooms.roomType'), searchValue: r => tx(ROOM_TYPES[r.room_type]), render: v => tx(ROOM_TYPES[v]) },
        { key: 'monthly_rent', label: t('rooms.monthlyRent'), render: v => formatCurrency(v) },
        { key: 'status', label: t('rooms.status'), searchValue: r => statusLabel(r.status), render: v => <StatusBadge status={v} /> }
      ]} />
    </div>
  )
}

export default function Buildings() {
  const { t } = useLanguage()
  const { data: buildings, loading, insert, update, remove } = useSupabase('buildings')
  const { data: apartments } = useSupabase('apartments')
  const { data: rooms } = useSupabase('rooms')
  const financials = useFinancials('building_financials', 'building_id', buildings)
  const [openId, setOpenId] = useState(null)
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)
  const open = buildings.find(b => b.id === openId)

  const roomsIn = useMemo(() => {
    const buildingOf = Object.fromEntries(apartments.map(a => [a.id, a.building_id]))
    return id => rooms.filter(r => buildingOf[r.apartment_id] === id)
  }, [apartments, rooms])
  const apartmentsIn = id => apartments.filter(a => a.building_id === id)
  const occupied = rooms.filter(r => r.status === 'occupied').length
  const all = Object.values(financials)

  const columns = [
    { key: 'name', label: t('buildings.buildingName'), searchValue: r => r.name, render: v => <span className="font-medium">{v}</span> },
    { key: 'address', label: t('buildings.address') },
    { key: 'city', label: t('buildings.city') },
    { id: 'apartments', key: 'id', label: t('nav.apartments'), render: v => apartmentsIn(v).length },
    {
      id: 'rooms', key: 'id', label: tx('Occupied rooms'),
      render: v => { const list = roomsIn(v); return `${list.filter(r => r.status === 'occupied').length} / ${list.length}` }
    },
    { id: 'rent', key: 'id', label: tx('Monthly rent'), render: v => formatCurrency(financials[v]?.monthly_revenue) },
    { id: 'due', key: 'id', label: tx('Due now'), render: v => formatCurrency(financials[v]?.outstanding_payments) },
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => (
        <div className="flex gap-0.5">
          <IconButton icon={Eye} label={tx('View details')} onClick={() => setOpenId(r.id)} />
          <IconButton icon={Edit2} color="blue" label={tx('Edit')} onClick={() => setDialog({ type: 'form', building: r })} />
          <IconButton icon={Trash2} color="red" label={apartmentsIn(r.id).length ? tx('Remove its apartments first') : tx('Delete')}
            disabled={apartmentsIn(r.id).length > 0} onClick={() => setDialog({ type: 'delete', building: r })} />
        </div>
      )
    }
  ]

  return (
    <div className="space-y-4">
      {open ? (
        <BuildingDetails building={open} apartments={apartmentsIn(open.id)} rooms={roomsIn(open.id)} figures={financials[open.id]}
          onBack={() => setOpenId(null)} onEdit={() => setDialog({ type: 'form', building: open })} />
      ) : (
        <>
          <PageHeader title={t('buildings.title')} subtitle={t('buildings.subtitle')}>
            <Button icon={Plus} onClick={() => setDialog({ type: 'form' })}>{t('buildings.addBuilding')}</Button>
          </PageHeader>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <StatCard icon={Building2} label={t('buildings.totalBuildings')} value={buildings.length} color="blue" />
            <StatCard icon={Home} label={t('buildings.totalApartments')} value={apartments.length} color="indigo" />
            <StatCard icon={DoorOpen} label={t('buildings.totalRooms')} value={rooms.length} color="purple" />
            <StatCard icon={TrendingUp} label={t('buildings.occupancyRate')} value={rate(occupied, rooms.length)} color="yellow" />
            <StatCard icon={DollarSign} label={tx('Monthly rent')} value={formatCurrency(sumBy(all, f => Number(f.monthly_revenue)))} color="green" />
            <StatCard icon={AlertTriangle} label={tx('Due now')} value={formatCurrency(sumBy(all, f => Number(f.outstanding_payments)))} color="red" />
          </div>
          {loading ? <Spinner /> : <DataTable columns={columns} data={buildings} onRowClick={r => setOpenId(r.id)} searchPlaceholder={t('buildings.searchPlaceholder')} />}
        </>
      )}
      <Modal isOpen={dialog?.type === 'form'} onClose={close} title={dialog?.building ? t('buildings.editBuilding') : t('buildings.addBuilding')}>
        <BuildingForm building={dialog?.building} insert={insert} update={update} onClose={close} />
      </Modal>
      <DeleteDialog item={dialog?.type === 'delete' && dialog.building} title={t('buildings.deleteBuilding')} onClose={close}
        onDelete={b => remove(b.id)} message={tx('Delete "{name}"?', { name: dialog?.building?.name })} />
    </div>
  )
}
