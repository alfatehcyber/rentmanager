import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { DoorOpen, Edit2, Key, LayoutGrid, List, Plus, Trash2, TrendingUp, Wrench } from 'lucide-react'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, DeleteDialog, Field, FilterSelect, Form, IconButton, Input, Notice, PageHeader, Pills, Select, Textarea } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { tx } from '../lib/i18n'
import { ROOM_TYPES, byId } from '../lib/labels'

// "occupied" is not here: it follows from an active contract.
const MANUAL_STATUSES = ['available', 'reserved', 'maintenance']
const STATUSES = ['available', 'occupied', 'reserved', 'maintenance']

function RoomForm({ room, rooms, apartments, apartmentId, nameOf, insert, update, onClose }) {
  const { t } = useLanguage()
  const occupied = room?.status === 'occupied'
  const [form, setForm] = useState({
    apartment_id: room?.apartment_id || apartmentId || '', room_number: room?.room_number || '', room_type: room?.room_type || 'medium',
    room_size: room?.room_size || '', monthly_rent: room?.monthly_rent ?? '', status: room?.status || 'available', notes: room?.notes || ''
  })
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) })
  const countIn = id => rooms.filter(r => r.apartment_id === id && r.id !== room?.id).length
  const isFull = a => countIn(a.id) >= a.num_rooms

  return (
    <Form submitLabel={tx(room ? 'Save' : 'Create')} onCancel={onClose} disabled={!apartments.length} onSubmit={async () => {
      const { status, ...rest } = form
      const row = { ...rest, room_number: form.room_number.trim(), monthly_rent: Number(form.monthly_rent), ...(!occupied && { status }) }
      await (room ? update(room.id, row) : insert(row))
      toast.success(tx(room ? 'Room updated' : 'Room created'))
      onClose()
    }}>
      {!apartments.length && <Notice tone="yellow">{tx('Add an apartment first.')}</Notice>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={t('rooms.apartment')} required>
          <Select {...bind('apartment_id')} required disabled={occupied}>
            <option value="">{t('apartments.selectApartment')}</option>
            {apartments.map(a => (
              <option key={a.id} value={a.id} disabled={isFull(a) && a.id !== room?.apartment_id}>
                {nameOf(a.id)} ({countIn(a.id)}/{a.num_rooms}){isFull(a) && ` - ${tx('full')}`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('rooms.roomNumber')} required><Input {...bind('room_number')} required /></Field>
        <Field label={t('rooms.roomType')} required>
          <Select {...bind('room_type')}>{Object.entries(ROOM_TYPES).map(([v, label]) => <option key={v} value={v}>{tx(label)}</option>)}</Select>
        </Field>
        <Field label={t('rooms.roomSize')}><Input {...bind('room_size')} placeholder={t('rooms.sizePlaceholder')} /></Field>
        <Field label={t('rooms.monthlyRent')} required hint={occupied ? tx('Applies to the next contract. Change the current rent in Contracts.') : undefined}>
          <Input type="number" {...bind('monthly_rent')} min="0" step="0.01" required />
        </Field>
        <Field label={t('rooms.status')} hint={tx('A room becomes occupied when it has an active contract.')}>
          <Select {...bind('status')} disabled={occupied}>
            {(occupied ? ['occupied'] : MANUAL_STATUSES).map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={t('buildings.notes')}><Textarea {...bind('notes')} /></Field>
    </Form>
  )
}

export default function Rooms() {
  const { t } = useLanguage()
  const { data: buildings } = useSupabase('buildings')
  const { data: apartments } = useSupabase('apartments')
  const { data: rooms, loading, insert, update, remove } = useSupabase('rooms')
  const [building, setBuilding] = useState('')
  const [apartment, setApartment] = useState('')
  const [status, setStatus] = useState('all')
  const [cards, setCards] = useState(false)
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)

  const buildingOf = useMemo(() => byId(buildings), [buildings])
  const apartmentOf = useMemo(() => byId(apartments), [apartments])
  const nameOf = id => {
    const a = apartmentOf[id]
    return a ? `${buildingOf[a.building_id]?.name || '-'} - ${a.apartment_number}` : '-'
  }
  const inPlace = useMemo(() => rooms.filter(r =>
    (!apartment || r.apartment_id === apartment) && (!building || apartmentOf[r.apartment_id]?.building_id === building)
  ), [rooms, building, apartment, apartmentOf])
  const rows = useMemo(() => (status === 'all' ? inPlace : inPlace.filter(r => r.status === status)), [inPlace, status])
  const count = s => inPlace.filter(r => r.status === s).length

  const actions = r => (
    <div className="flex gap-0.5">
      <IconButton icon={Edit2} color="blue" label={tx('Edit')} onClick={() => setDialog({ type: 'form', room: r })} />
      <IconButton icon={Trash2} color="red" disabled={r.status === 'occupied'}
        label={r.status === 'occupied' ? tx('End its contract first') : tx('Delete')} onClick={() => setDialog({ type: 'delete', room: r })} />
    </div>
  )

  const columns = [
    { key: 'room_number', label: t('rooms.roomNumber'), searchValue: r => r.room_number, render: v => <span className="font-medium">{v}</span> },
    { key: 'apartment_id', label: t('rooms.apartment'), searchValue: r => nameOf(r.apartment_id), render: v => nameOf(v) },
    { key: 'room_type', label: t('rooms.roomType'), searchValue: r => tx(ROOM_TYPES[r.room_type]), render: v => tx(ROOM_TYPES[v]) },
    { key: 'room_size', label: t('rooms.roomSize'), render: v => v || '-' },
    { key: 'monthly_rent', label: t('rooms.monthlyRent'), searchValue: r => r.monthly_rent, render: v => <span className="font-medium">{formatCurrency(v)}</span> },
    { key: 'status', label: t('rooms.status'), searchValue: r => statusLabel(r.status), render: v => <StatusBadge status={v} /> },
    { key: 'actions', label: t('common.actions'), render: (_, r) => actions(r) }
  ]

  return (
    <div className="space-y-4">
      <PageHeader title={t('rooms.title')} subtitle={t('rooms.subtitle')}>
        <Button icon={Plus} onClick={() => setDialog({ type: 'form' })}>{t('rooms.addRoom')}</Button>
      </PageHeader>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard icon={DoorOpen} label={t('rooms.available')} value={count('available')} color="green" />
        <StatCard icon={Key} label={t('rooms.occupied')} value={count('occupied')} color="blue" />
        <StatCard icon={Wrench} label={t('rooms.maintenance')} value={count('maintenance')} color="orange" />
        <StatCard icon={TrendingUp} label={t('rooms.occupancyRate')} value={`${inPlace.length ? Math.round((count('occupied') / inPlace.length) * 100) : 0}%`} color="purple" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <FilterSelect label={t('apartments.building')} value={building} onChange={e => { setBuilding(e.target.value); setApartment('') }}>
          <option value="">{t('rooms.allBuildings')}</option>
          {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </FilterSelect>
        <FilterSelect label={t('rooms.apartment')} value={apartment} onChange={e => setApartment(e.target.value)}>
          <option value="">{t('rooms.allApartments')}</option>
          {apartments.filter(a => !building || a.building_id === building).map(a => <option key={a.id} value={a.id}>{nameOf(a.id)}</option>)}
        </FilterSelect>
        <div className="flex ms-auto border border-gray-200 rounded-lg bg-white p-0.5">
          {[[false, List, t('rooms.listView')], [true, LayoutGrid, t('rooms.cardView')]].map(([value, Icon, label]) => (
            <button key={label} type="button" title={label} aria-label={label} aria-pressed={cards === value} onClick={() => setCards(value)}
              className={`p-2 rounded-md ${cards === value ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}><Icon className="h-4 w-4" /></button>
          ))}
        </div>
      </div>
      <Pills value={status} onChange={setStatus} options={[['all', tx('All'), inPlace.length], ...STATUSES.map(s => [s, statusLabel(s), count(s)])]} />

      {loading ? <Spinner /> : !cards ? <DataTable key={status} columns={columns} data={rows} searchPlaceholder={t('rooms.searchPlaceholder')} />
        : rows.length === 0 ? <p className="text-center text-gray-500 py-12">{t('common.noData')}</p> : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {rows.map(r => (
              <div key={r.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800">{r.room_number}</p>
                    <p className="text-xs text-gray-500 truncate">{nameOf(r.apartment_id)}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                <div className="flex items-end justify-between mt-3">
                  <div>
                    <p className="text-xs text-gray-500">{tx(ROOM_TYPES[r.room_type])}{r.room_size && `, ${r.room_size}`}</p>
                    <p className="font-bold text-gray-800">{formatCurrency(r.monthly_rent)}</p>
                  </div>
                  {actions(r)}
                </div>
              </div>
            ))}
          </div>
        )}

      <Modal isOpen={dialog?.type === 'form'} onClose={close} title={dialog?.room ? t('rooms.editRoom') : t('rooms.addRoom')} size="lg">
        <RoomForm room={dialog?.room} rooms={rooms} apartments={apartments} apartmentId={apartment} nameOf={nameOf} insert={insert} update={update} onClose={close} />
      </Modal>
      <DeleteDialog item={dialog?.type === 'delete' && dialog.room} title={t('rooms.deleteRoom')} onClose={close}
        onDelete={r => remove(r.id)} message={tx('Delete "{name}"?', { name: dialog?.room?.room_number })} />
    </div>
  )
}
