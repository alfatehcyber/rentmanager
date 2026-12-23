import { useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { DoorOpen, Edit2, LogOut, Plus, Trash2, UserPen, UserPlus, Wallet } from 'lucide-react'
import { useSupabase } from '../hooks/useSupabase'
import Modal from '../components/Modal'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, DeleteDialog, DetailList, Field, Form, Input, Notice, PageHeader, Select } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { formatDate, rentPeriodCount, rentalEnd, todayISO } from '../lib/dates'
import { tx } from '../lib/i18n'
import { byId } from '../lib/labels'
import { totalDue, totalReceived } from '../lib/payments'
import { addRoom, currentContracts } from '../lib/simple'
import { createContract } from '../lib/workflow'
import { EditForm, TerminateForm } from './Contracts'
import { SettleForm } from './Deposits'
import { TenantForm } from './Tenants'

const DURATIONS = { 1: '1 month', 3: '3 months', 6: '6 months', 12: '1 year', 24: '2 years' }

function RoomForm({ room, places, update, onClose }) {
  const [form, setForm] = useState({
    apartment_id: places[0]?.id || '', room_number: room?.room_number || '', monthly_rent: room?.monthly_rent ?? '', status: room?.status || 'available'
  })
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) })
  return (
    <Form submitLabel={tx(room ? 'Save' : 'Add')} onCancel={onClose} onSubmit={async () => {
      const row = { room_number: form.room_number.trim(), monthly_rent: Number(form.monthly_rent) }
      await (room ? update(room.id, { ...row, status: form.status }) : addRoom({ ...row, apartment_id: form.apartment_id }))
      toast.success(tx(room ? 'Room updated' : 'Room created'))
      onClose()
    }}>
      {!room && places.length > 1 && (
        <Field label={tx('Place')} required>
          <Select {...bind('apartment_id')} required>{places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        </Field>
      )}
      <Field label={tx('Room number or name')} required><Input {...bind('room_number')} required pattern=".*\S.*" /></Field>
      <Field label={tx('Monthly rent')} required><Input type="number" inputMode="decimal" {...bind('monthly_rent')} min="0.01" step="0.01" required /></Field>
      {room && room.status !== 'occupied' && (
        <Field label={tx('Status')}>
          <Select {...bind('status')}>{['available', 'reserved', 'maintenance'].map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select>
        </Field>
      )}
    </Form>
  )
}

function RentForm({ room, freeTenants, insert, update, onClose }) {
  const [form, setForm] = useState({
    tenant_id: '', full_name: '', phone: '', start_date: todayISO(), months: 12, monthly_rent: room.monthly_rent || '', deposit_amount: ''
  })
  // Saved already when a later step fails; trying again must not add the tenant twice.
  const added = useRef(null)
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) })
  const end = form.start_date && rentalEnd(form.start_date, Number(form.months))
  const count = end ? rentPeriodCount(form.start_date, end) : 0

  async function tenantId() {
    if (form.tenant_id) return form.tenant_id
    const person = { full_name: form.full_name.trim(), phone: form.phone.trim() }
    if (added.current) await update(added.current, person)
    else added.current = (await insert(person)).id
    return added.current
  }

  return (
    <Form submitLabel={tx('Save')} onCancel={onClose} onSubmit={async () => {
      await createContract({
        tenant_id: await tenantId(), room_id: room.id, start_date: form.start_date, end_date: end,
        monthly_rent: Number(form.monthly_rent), deposit_amount: Number(form.deposit_amount) || 0
      })
      toast.success(tx('Tenant added'))
      onClose()
    }}>
      {freeTenants.length > 0 && (
        <Field label={tx('Tenant')}>
          <Select {...bind('tenant_id')}>
            <option value="">{tx('New tenant')}</option>
            {freeTenants.filter(p => p.id !== added.current).map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
        </Field>
      )}
      {!form.tenant_id && (
        <>
          <Field label={tx('Tenant name')} required><Input {...bind('full_name')} required pattern=".*\S.*" /></Field>
          <Field label={tx('Phone')} required><Input type="tel" {...bind('phone')} required pattern=".*\S.*" /></Field>
        </>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={tx('Count rent from')} required><Input type="date" {...bind('start_date')} required /></Field>
        <Field label={tx('For how long')} required>
          <Select {...bind('months')}>{Object.entries(DURATIONS).map(([m, label]) => <option key={m} value={m}>{tx(label)}</option>)}</Select>
        </Field>
        <Field label={tx('Monthly rent')} required><Input type="number" inputMode="decimal" {...bind('monthly_rent')} min="0.01" step="0.01" required /></Field>
        <Field label={tx('Deposit amount')} hint={tx('Leave empty if there is none')}><Input type="number" inputMode="decimal" {...bind('deposit_amount')} min="0" step="0.01" /></Field>
      </div>
      {count > 0 && Number(form.monthly_rent) > 0 && (
        <Notice tone="blue">{tx('{count} payments of {rent}, until {date}.', { count, rent: formatCurrency(form.monthly_rent), date: formatDate(end) })}</Notice>
      )}
    </Form>
  )
}

export default function SimpleRooms() {
  const { data: buildings } = useSupabase('buildings')
  const { data: apartments } = useSupabase('apartments')
  const { data: rooms, update, remove } = useSupabase('rooms')
  const { data: tenants, insert: insertTenant, update: updateTenant } = useSupabase('tenants')
  const { data: contracts } = useSupabase('contracts')
  const { data: deposits } = useSupabase('deposits')
  const { data: payments } = useSupabase('payments')
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)
  const show = type => setDialog({ ...dialog, type })

  const contractOf = useMemo(() => currentContracts(contracts), [contracts])
  const tenantOf = useMemo(() => byId(tenants), [tenants])
  const places = useMemo(() => {
    const buildingOf = byId(buildings)
    return apartments.map(a => ({ id: a.id, name: `${buildingOf[a.building_id]?.name || '-'} - ${a.apartment_number}` }))
  }, [apartments, buildings])
  const placeOf = byId(places)
  const sorted = [...rooms].sort((a, b) => (placeOf[a.apartment_id]?.name || '').localeCompare(placeOf[b.apartment_id]?.name || '')
    || a.room_number.localeCompare(b.room_number, undefined, { numeric: true }))
  const renting = new Set(contracts.filter(c => c.status === 'active').map(c => c.tenant_id))

  // The dialog keeps ids only, so it always shows the latest data.
  const room = rooms.find(r => r.id === dialog?.roomId)
  const contract = contracts.find(c => c.id === dialog?.contractId)
  const tenant = tenantOf[contract?.tenant_id]
  const paid = contract ? payments.filter(p => p.contract_id === contract.id) : []
  const deposit = contract && deposits.find(d => d.contract_id === contract.id && d.status === 'held')
  const who = { tenant: tenant?.full_name || '-', room: room?.room_number || '-' }
  const is = type => dialog?.type === type

  return (
    <div className="space-y-4">
      <PageHeader title={tx('Rooms')}>
        <Button icon={Plus} onClick={() => setDialog({ type: 'room' })}>{tx('Add room')}</Button>
      </PageHeader>

      {rooms.length === 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center text-gray-500">
          <DoorOpen className="h-10 w-10 mx-auto mb-3" aria-hidden="true" />{tx('No rooms yet. Add the first one.')}
        </div>
      )}

      <ul className="grid sm:grid-cols-2 gap-3">
        {sorted.map(r => {
          const c = contractOf[r.id]
          const open = type => setDialog({ type, roomId: r.id, contractId: c?.id })
          return (
            <li key={r.id} className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-lg font-bold text-gray-800 break-words">{r.room_number}</p>
                  {places.length > 1 && <p className="text-sm text-gray-500">{placeOf[r.apartment_id]?.name}</p>}
                </div>
                <StatusBadge status={r.status} />
              </div>
              <div className="flex-1">
                {c && <p className="font-medium text-gray-800">{tenantOf[c.tenant_id]?.full_name || '-'}</p>}
                <p className="text-sm text-gray-500">{tx('{rent} a month', { rent: formatCurrency(c ? c.monthly_rent : r.monthly_rent) })}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!c && r.status !== 'maintenance' && <Button icon={UserPlus} onClick={() => open('rent')}>{tx('Add tenant')}</Button>}
                <Button variant="secondary" onClick={() => open('details')}>{tx('Details')}</Button>
              </div>
            </li>
          )
        })}
      </ul>

      <Modal isOpen={is('room')} onClose={close} title={tx(room ? 'Edit room' : 'Add room')}>
        <RoomForm room={room} places={places} update={update} onClose={close} />
      </Modal>
      <Modal isOpen={is('rent') && Boolean(room)} onClose={close} title={tx('Add a tenant to room {room}', { room: who.room })}>
        {room && <RentForm room={room} freeTenants={tenants.filter(p => !renting.has(p.id))} insert={insertTenant} update={updateTenant} onClose={close} />}
      </Modal>
      <Modal isOpen={is('details') && Boolean(room)} onClose={close} title={`${tx('Room')} ${who.room}`}>
        {room && (
          <div className="space-y-4">
            <DetailList items={contract ? [
              [tx('Tenant'), who.tenant], [tx('Phone'), <a key="phone" dir="ltr" className="text-blue-600" href={`tel:${tenant?.phone?.replace(/[^\d+]/g, '')}`}>{tenant?.phone}</a>],
              [tx('Period'), `${formatDate(contract.start_date)} - ${formatDate(contract.end_date)}`],
              [tx('Monthly rent'), formatCurrency(contract.monthly_rent)], [tx('Deposit'), formatCurrency(contract.deposit_amount)],
              [tx('Received'), formatCurrency(totalReceived(paid))], [tx('Due now'), formatCurrency(totalDue(paid))]
            ] : [[tx('Status'), <StatusBadge key="status" status={room.status} />], [tx('Monthly rent'), formatCurrency(room.monthly_rent)]]} />
            <div className="grid sm:grid-cols-2 gap-2">
              {contract && tenant && <Button variant="secondary" icon={UserPen} onClick={() => show('tenant')}>{tx('Edit tenant')}</Button>}
              {contract && <Button variant="secondary" icon={Wallet} onClick={() => show('terms')}>{tx('Change the rent')}</Button>}
              <Button variant="secondary" icon={Edit2} onClick={() => show('room')}>{tx('Edit room')}</Button>
              {contract
                ? <Button variant="danger" icon={LogOut} onClick={() => show('end')}>{tx('The tenant is leaving')}</Button>
                : <Button variant="danger" icon={Trash2} onClick={() => show('delete')}>{tx('Delete room')}</Button>}
            </div>
          </div>
        )}
      </Modal>
      <Modal isOpen={is('tenant')} onClose={close} title={tx('Edit tenant')} size="lg">
        {tenant && <TenantForm tenant={tenant} update={updateTenant} onClose={close} />}
      </Modal>
      <Modal isOpen={is('terms')} onClose={close} title={tx('Change the rent')}>
        {contract && <EditForm contract={contract} onDone={close} onClose={close} />}
      </Modal>
      <Modal isOpen={is('end')} onClose={close} title={tx('The tenant is leaving')}>
        {contract && (
          <TerminateForm contract={contract} who={who} onClose={close} onDone={() => (deposit ? show('settle') : close())}>
            <Notice tone="yellow">{tx('The rental of {tenant} ends today and the room becomes free. Rent already due stays on the Home page.', { tenant: who.tenant })}</Notice>
          </TerminateForm>
        )}
      </Modal>
      <Modal isOpen={is('settle') && Boolean(deposit)} onClose={close} title={tx('Settle deposit')}>
        {deposit && <SettleForm deposit={deposit} tenant={who.tenant} onDone={close} onClose={close} />}
      </Modal>
      <DeleteDialog item={is('delete') && room} title={tx('Delete room')} onClose={close} onDelete={r => remove(r.id)}
        message={tx('Delete "{name}"?', { name: who.room })} />
    </div>
  )
}
