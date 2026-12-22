import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, Check, DollarSign, Edit2, Home, Plus, Trash2, TrendingUp, X, Zap } from 'lucide-react'
import { useFinancials } from '../hooks/useFinancials'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import { Button, DeleteDialog, Field, FilterSelect, Form, IconButton, Input, Notice, PageHeader, Select, Textarea } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { tx } from '../lib/i18n'
import { byId } from '../lib/labels'
import { sumBy } from '../lib/payments'

const FEATURES = [['has_electricity', 'electricity'], ['has_water', 'water'], ['has_internet', 'internet'], ['is_furnished', 'furnished']]

function ApartmentForm({ apartment, buildings, buildingId, roomCount, insert, update, onClose }) {
  const { t } = useLanguage()
  const [form, setForm] = useState({
    building_id: apartment?.building_id || buildingId || (buildings.length === 1 ? buildings[0].id : ''),
    apartment_number: apartment?.apartment_number || '',
    floor_number: apartment?.floor_number ?? 1, num_rooms: apartment?.num_rooms ?? 1, num_bathrooms: apartment?.num_bathrooms ?? 1,
    has_electricity: apartment?.has_electricity ?? true, has_water: apartment?.has_water ?? true,
    has_internet: apartment?.has_internet ?? false, is_furnished: apartment?.is_furnished ?? false, notes: apartment?.notes || ''
  })
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) })
  return (
    <Form submitLabel={tx(apartment ? 'Save' : 'Create')} onCancel={onClose} disabled={!buildings.length} onSubmit={async () => {
      const row = {
        ...form, apartment_number: form.apartment_number.trim(),
        floor_number: Number(form.floor_number), num_rooms: Number(form.num_rooms), num_bathrooms: Number(form.num_bathrooms)
      }
      await (apartment ? update(apartment.id, row) : insert(row))
      toast.success(tx(apartment ? 'Apartment updated' : 'Apartment created'))
      onClose()
    }}>
      {!buildings.length && <Notice tone="yellow">{tx('Add a building first.')}</Notice>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={t('apartments.building')} required>
          <Select {...bind('building_id')} required>
            <option value="">{t('apartments.selectBuilding')}</option>
            {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
        <Field label={t('apartments.apartmentNumber')} required><Input {...bind('apartment_number')} required /></Field>
        <Field label={t('apartments.floorNumber')} required><Input type="number" {...bind('floor_number')} required /></Field>
        <Field label={t('apartments.numberOfRooms')} required hint={roomCount > 0 ? tx('{count} rooms already added', { count: roomCount }) : undefined}>
          <Input type="number" {...bind('num_rooms')} min={Math.max(1, roomCount)} required />
        </Field>
        <Field label={t('apartments.bathrooms')} required><Input type="number" {...bind('num_bathrooms')} min="0" required /></Field>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {FEATURES.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={Boolean(form[key])} onChange={e => setForm({ ...form, [key]: e.target.checked })} className="h-4 w-4" />
            {t(`apartments.${label}`)}
          </label>
        ))}
      </div>
      <Field label={t('buildings.notes')}><Textarea {...bind('notes')} /></Field>
    </Form>
  )
}

function Occupancy({ occupied, total }) {
  const { t } = useLanguage()
  const [label, color] = total === 0 ? [t('apartments.noRooms'), 'bg-gray-100 text-gray-600']
    : occupied === total ? [t('apartments.fullyOccupied'), 'bg-green-100 text-green-700']
      : occupied > 0 ? [t('apartments.partiallyOccupied'), 'bg-yellow-100 text-yellow-700']
        : [t('rooms.available'), 'bg-blue-100 text-blue-700']
  return <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${color}`}>{label}</span>
}

export default function Apartments() {
  const { t } = useLanguage()
  const { data: buildings } = useSupabase('buildings')
  const { data: apartments, loading, insert, update, remove } = useSupabase('apartments')
  const { data: rooms } = useSupabase('rooms')
  const financials = useFinancials('apartment_financials', 'apartment_id', apartments)
  const [building, setBuilding] = useState('')
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)

  const buildingOf = useMemo(() => byId(buildings), [buildings])
  const rows = useMemo(() => (building ? apartments.filter(a => a.building_id === building) : apartments), [apartments, building])
  const roomsIn = id => rooms.filter(r => r.apartment_id === id)
  const occupiedIn = id => roomsIn(id).filter(r => r.status === 'occupied').length
  // The cards follow the building filter, like the table.
  const total = key => sumBy(rows, a => Number(financials[a.id]?.[key] || 0))
  const roomTotal = sumBy(rows, a => roomsIn(a.id).length)

  const columns = [
    { key: 'apartment_number', label: t('apartments.apartmentNumber'), searchValue: r => r.apartment_number, render: v => <span className="font-medium">{v}</span> },
    { key: 'building_id', label: t('apartments.building'), searchValue: r => buildingOf[r.building_id]?.name, render: v => buildingOf[v]?.name || '-' },
    { key: 'floor_number', label: t('apartments.floorNumber') },
    { id: 'rooms', key: 'id', label: tx('Occupied rooms'), render: v => `${occupiedIn(v)} / ${roomsIn(v).length}` },
    { id: 'occupancy', key: 'id', label: t('rooms.status'), render: v => <Occupancy occupied={occupiedIn(v)} total={roomsIn(v).length} /> },
    { id: 'rent', key: 'id', label: tx('Monthly rent'), render: v => formatCurrency(financials[v]?.monthly_rental_income) },
    { id: 'due', key: 'id', label: tx('Due now'), render: v => formatCurrency(financials[v]?.outstanding_rent) },
    { id: 'utilities', key: 'id', label: tx('Utilities this month'), render: v => formatCurrency(financials[v]?.utility_cost) },
    { id: 'net', key: 'id', label: t('apartments.netIncome'), render: v => <span className="font-medium">{formatCurrency(financials[v]?.net_income)}</span> },
    ...FEATURES.slice(0, 3).map(([key, label]) => ({
      key, label: t(`apartments.${label}`),
      render: v => (v ? <Check className="h-4 w-4 text-green-600" aria-label={tx('Yes')} /> : <X className="h-4 w-4 text-gray-400" aria-label={tx('No')} />)
    })),
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => (
        <div className="flex gap-0.5">
          <IconButton icon={Edit2} color="blue" label={tx('Edit')} onClick={() => setDialog({ type: 'form', apartment: r })} />
          <IconButton icon={Trash2} color="red" label={roomsIn(r.id).length ? tx('Remove its rooms first') : tx('Delete')}
            disabled={roomsIn(r.id).length > 0} onClick={() => setDialog({ type: 'delete', apartment: r })} />
        </div>
      )
    }
  ]

  return (
    <div className="space-y-4">
      <PageHeader title={t('apartments.title')} subtitle={t('apartments.subtitle')}>
        <Button icon={Plus} onClick={() => setDialog({ type: 'form' })}>{t('apartments.addApartment')}</Button>
      </PageHeader>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard icon={Home} label={t('apartments.title')} value={rows.length} color="blue" />
        <StatCard icon={TrendingUp} label={t('rooms.occupancyRate')} value={`${roomTotal ? Math.round((sumBy(rows, a => occupiedIn(a.id)) / roomTotal) * 100) : 0}%`} color="indigo" />
        <StatCard icon={DollarSign} label={tx('Monthly rent')} value={formatCurrency(total('monthly_rental_income'))} color="green" />
        <StatCard icon={AlertTriangle} label={tx('Due now')} value={formatCurrency(total('outstanding_rent'))} color="red" />
        <StatCard icon={Zap} label={tx('Utilities this month')} value={formatCurrency(total('utility_cost'))} color="yellow" />
        <StatCard icon={DollarSign} label={t('apartments.netIncome')} value={formatCurrency(total('net_income'))} color="purple" />
      </div>
      <FilterSelect label={t('apartments.building')} value={building} onChange={e => setBuilding(e.target.value)}>
        <option value="">{t('rooms.allBuildings')}</option>
        {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </FilterSelect>
      {loading ? <Spinner /> : <DataTable columns={columns} data={rows} searchPlaceholder={t('apartments.searchPlaceholder')} />}

      <Modal isOpen={dialog?.type === 'form'} onClose={close} title={dialog?.apartment ? t('apartments.editApartment') : t('apartments.addApartment')} size="lg">
        <ApartmentForm apartment={dialog?.apartment} buildings={buildings} buildingId={building} insert={insert} update={update} onClose={close}
          roomCount={dialog?.apartment ? roomsIn(dialog.apartment.id).length : 0} />
      </Modal>
      <DeleteDialog item={dialog?.type === 'delete' && dialog.apartment} title={t('apartments.deleteApartment')} onClose={close}
        onDelete={a => remove(a.id)} message={tx('Delete "{name}"?', { name: dialog?.apartment?.apartment_number })} />
    </div>
  )
}
