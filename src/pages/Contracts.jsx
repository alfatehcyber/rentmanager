import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Clock, Edit2, Eye, Plus, StopCircle, Trash2 } from 'lucide-react'
import { supabase, unwrap } from '../lib/supabase'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import Spinner from '../components/Spinner'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, DeleteDialog, DetailList, Field, Form, IconButton, Input, Notice, PageHeader, Pills, Select, Textarea } from '../components/ui'
import { formatCurrency, formatCurrencyShort } from '../lib/currency'
import { daysUntil, formatDate, formatMonth, rentPeriodCount } from '../lib/dates'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'
import { byId } from '../lib/labels'
import { totalDue, totalReceived } from '../lib/payments'
import { createContract, terminateContract, updateContractTerms } from '../lib/workflow'

function CreateForm({ tenants, rooms, apartments, contracts, onDone, onClose }) {
  const [form, setForm] = useState({ tenant_id: '', room_id: '', start_date: '', end_date: '', monthly_rent: '', deposit_amount: '', notes: '' })
  const set = patch => setForm(prev => ({ ...prev, ...patch }))
  const active = contracts.filter(c => c.status === 'active')
  const busyTenants = new Set(active.map(c => c.tenant_id))
  const busyRooms = new Set(active.map(c => c.room_id))
  const freeRooms = rooms.filter(r => !busyRooms.has(r.id) && r.status !== 'maintenance')
  const count = rentPeriodCount(form.start_date, form.end_date)

  return (
    <Form submitLabel={tx('Create')} onCancel={onClose} onSubmit={async () => {
      await createContract({ ...form, monthly_rent: Number(form.monthly_rent), deposit_amount: Number(form.deposit_amount) || 0 })
      toast.success(tx('Contract created with {count} monthly payments.', { count }))
      await onDone()
    }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={tx('Tenant')} required>
          <Select value={form.tenant_id} onChange={e => set({ tenant_id: e.target.value })} required>
            <option value="">{tx('Select tenant')}</option>
            {tenants.map(p => (
              <option key={p.id} value={p.id} disabled={busyTenants.has(p.id)}>{p.full_name}{busyTenants.has(p.id) && ` (${tx('has an active contract')})`}</option>
            ))}
          </Select>
        </Field>
        <Field label={tx('Room')} required>
          <Select value={form.room_id} required onChange={e => {
            const room = rooms.find(r => r.id === e.target.value)
            set({ room_id: e.target.value, monthly_rent: room?.monthly_rent ?? form.monthly_rent })
          }}>
            <option value="">{tx('Select room')}</option>
            {freeRooms.map(r => (
              <option key={r.id} value={r.id}>{r.room_number} ({tx('Apt {number}', { number: apartments[r.apartment_id]?.apartment_number })}) {formatCurrencyShort(r.monthly_rent)}{r.status === 'reserved' && ` - ${statusLabel('reserved')}`}</option>
            ))}
          </Select>
        </Field>
        <Field label={tx('Start date')} required><Input type="date" value={form.start_date} onChange={e => set({ start_date: e.target.value })} required /></Field>
        <Field label={tx('End date')} required><Input type="date" value={form.end_date} onChange={e => set({ end_date: e.target.value })} min={form.start_date || undefined} required /></Field>
        <Field label={tx('Monthly rent')} required><Input type="number" value={form.monthly_rent} onChange={e => set({ monthly_rent: e.target.value })} min="0.01" step="0.01" required /></Field>
        <Field label={tx('Deposit amount')}><Input type="number" value={form.deposit_amount} onChange={e => set({ deposit_amount: e.target.value })} min="0" step="0.01" /></Field>
      </div>
      <Field label={tx('Notes')}><Textarea value={form.notes} onChange={e => set({ notes: e.target.value })} /></Field>
      {freeRooms.length === 0 && <Notice tone="yellow">{tx('There are no free rooms. Add a room or end a contract first.')}</Notice>}
      {count > 0 && Number(form.monthly_rent) > 0 && (
        <Notice tone="blue">{tx('This creates {count} monthly payments of {rent}, {total} in total.', {
          count, rent: formatCurrency(form.monthly_rent), total: formatCurrency(count * form.monthly_rent)
        })}</Notice>
      )}
    </Form>
  )
}

function EditForm({ contract, onDone, onClose }) {
  const [form, setForm] = useState({ monthly_rent: contract.monthly_rent, deposit_amount: contract.deposit_amount || 0, notes: contract.notes || '' })
  const set = patch => setForm(prev => ({ ...prev, ...patch }))
  return (
    <Form submitLabel={tx('Save')} onCancel={onClose} onSubmit={async () => {
      await updateContractTerms(contract.id, { ...form, monthly_rent: Number(form.monthly_rent), deposit_amount: Number(form.deposit_amount) || 0 })
      toast.success(tx('Contract updated'))
      await onDone()
    }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={tx('Monthly rent')} required><Input type="number" value={form.monthly_rent} onChange={e => set({ monthly_rent: e.target.value })} min="0.01" step="0.01" required /></Field>
        <Field label={tx('Deposit amount')}><Input type="number" value={form.deposit_amount} onChange={e => set({ deposit_amount: e.target.value })} min="0" step="0.01" /></Field>
      </div>
      {Number(form.monthly_rent) !== Number(contract.monthly_rent) && (
        <Notice tone="blue">{tx('The new rent applies from next month. Months already due keep the old rent.')}</Notice>
      )}
      <Field label={tx('Notes')}><Textarea value={form.notes} onChange={e => set({ notes: e.target.value })} /></Field>
    </Form>
  )
}

function TerminateForm({ contract, who, onDone, onClose }) {
  const [reason, setReason] = useState('')
  return (
    <Form variant="danger" submitLabel={tx('Terminate contract')} onCancel={onClose} onSubmit={async () => {
      await terminateContract(contract.id, reason.trim())
      toast.success(tx('Contract terminated. Room {room} is free now.', { room: who.room }))
      await onDone()
    }}>
      <Notice tone="yellow">{tx('The contract of {tenant} ends now and payments for future months are cancelled. Rent already due stays owed, and the deposit is settled on the Deposits page.', { tenant: who.tenant })}</Notice>
      <Field label={tx('Reason for termination')}><Textarea value={reason} onChange={e => setReason(e.target.value)} /></Field>
    </Form>
  )
}

function Details({ contract, who }) {
  const [payments, setPayments] = useState(null)
  useEffect(() => {
    let active = true
    supabase.from('payments').select('*').eq('contract_id', contract.id).is('deleted_at', null).order('payment_month')
      .then(unwrap)
      .then(rows => { if (active) setPayments(rows) }, err => toast.error(errorMessage(err)))
    return () => { active = false }
  }, [contract.id])

  return (
    <div className="space-y-4">
      <DetailList items={[
        [tx('Tenant'), who.tenant], [tx('Room'), who.room],
        [tx('Status'), <StatusBadge key="status" status={contract.status} />],
        [tx('Period'), `${formatDate(contract.start_date)} - ${formatDate(contract.end_date)}`],
        [tx('Monthly rent'), formatCurrency(contract.monthly_rent)],
        [tx('Deposit'), formatCurrency(contract.deposit_amount)],
        payments && [tx('Received'), formatCurrency(totalReceived(payments))],
        payments && [tx('Due now'), formatCurrency(totalDue(payments))],
        contract.notes && [tx('Notes'), contract.notes]
      ]} />
      <h3 className="text-sm font-semibold text-gray-700">{tx('Payments')}</h3>
      {!payments ? <Spinner /> : (
        <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100">
          {payments.map(p => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="text-gray-700">{formatMonth(p.payment_month)}</span>
              <span className="flex items-center gap-3"><span className="font-medium">{formatCurrency(p.amount)}</span><StatusBadge status={p.status} /></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function Contracts() {
  const { t } = useLanguage()
  const { data: tenants } = useSupabase('tenants', { includeDeleted: true })
  const { data: rooms, refresh: refreshRooms } = useSupabase('rooms', { includeDeleted: true })
  const { data: apartments } = useSupabase('apartments', { includeDeleted: true })
  const { data: contracts, loading, remove, refresh } = useSupabase('contracts')
  const [filter, setFilter] = useState('all')
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)
  const done = async () => { await Promise.all([refresh(), refreshRooms()]); close() }
  const contract = dialog?.contract

  const tenantOf = useMemo(() => byId(tenants), [tenants])
  const roomOf = useMemo(() => byId(rooms), [rooms])
  const apartmentOf = useMemo(() => byId(apartments), [apartments])
  const who = c => ({ tenant: tenantOf[c.tenant_id]?.full_name || '-', room: roomOf[c.room_id]?.room_number || '-' })
  const rows = useMemo(() => (filter === 'all' ? contracts : contracts.filter(c => c.status === filter)), [contracts, filter])

  const columns = [
    { key: 'tenant_id', label: t('contracts.tenant'), searchValue: r => who(r).tenant, render: (_, r) => <span className="font-medium">{who(r).tenant}</span> },
    { key: 'room_id', label: t('contracts.room'), searchValue: r => who(r).room, render: (_, r) => who(r).room },
    { key: 'start_date', label: t('contracts.startDate'), searchValue: r => r.start_date, render: v => formatDate(v) },
    {
      key: 'end_date', label: t('contracts.endDate'), searchValue: r => r.end_date,
      render: (v, r) => {
        const days = daysUntil(v)
        return (
          <span className="flex items-center gap-2">
            {formatDate(v)}
            {r.status === 'active' && days >= 0 && days <= 30 && (
              <span className={`text-xs flex items-center gap-1 font-semibold ${days <= 7 ? 'text-red-600' : 'text-orange-600'}`}>
                <Clock className="h-3 w-3" />{tx('{days} days left', { days })}
              </span>
            )}
          </span>
        )
      }
    },
    { id: 'duration', key: 'duration_months', label: t('contracts.duration'), render: (_, r) => tx('{count} months', { count: rentPeriodCount(r.start_date, r.end_date) }) },
    { key: 'monthly_rent', label: t('contracts.rent'), searchValue: r => r.monthly_rent, render: v => <span className="font-medium">{formatCurrency(v)}</span> },
    { key: 'status', label: t('rooms.status'), searchValue: r => statusLabel(r.status), render: v => <StatusBadge status={v} /> },
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => (
        <div className="flex gap-0.5">
          <IconButton icon={Eye} label={tx('View details')} onClick={() => setDialog({ type: 'view', contract: r })} />
          {r.status === 'active' ? (
            <>
              <IconButton icon={Edit2} color="blue" label={tx('Edit')} onClick={() => setDialog({ type: 'edit', contract: r })} />
              <IconButton icon={StopCircle} color="orange" label={tx('Terminate contract')} onClick={() => setDialog({ type: 'terminate', contract: r })} />
            </>
          ) : <IconButton icon={Trash2} color="red" label={tx('Delete')} onClick={() => setDialog({ type: 'delete', contract: r })} />}
        </div>
      )
    }
  ]

  return (
    <div className="space-y-4">
      <PageHeader title={t('contracts.title')} subtitle={t('contracts.subtitle')}>
        <Button icon={Plus} onClick={() => setDialog({ type: 'add' })}>{t('contracts.addContract')}</Button>
      </PageHeader>
      <Pills value={filter} onChange={setFilter} options={['all', 'active', 'expired', 'terminated'].map(s =>
        [s, s === 'all' ? tx('All') : statusLabel(s), s === 'all' ? contracts.length : contracts.filter(c => c.status === s).length])} />
      {loading ? <Spinner /> : <DataTable key={filter} columns={columns} data={rows} searchPlaceholder={t('contracts.searchPlaceholder')} />}

      <Modal isOpen={dialog?.type === 'add'} onClose={close} title={t('contracts.addContract')} size="lg">
        <CreateForm tenants={tenants.filter(p => !p.deleted_at)} rooms={rooms.filter(r => !r.deleted_at)} apartments={apartmentOf} contracts={contracts} onDone={done} onClose={close} />
      </Modal>
      <Modal isOpen={dialog?.type === 'edit'} onClose={close} title={t('contracts.editContract')}>
        {contract && <EditForm contract={contract} onDone={done} onClose={close} />}
      </Modal>
      <Modal isOpen={dialog?.type === 'terminate'} onClose={close} title={t('contracts.terminateContract')}>
        {contract && <TerminateForm contract={contract} who={who(contract)} onDone={done} onClose={close} />}
      </Modal>
      <Modal isOpen={dialog?.type === 'view'} onClose={close} title={tx('Contract details')} size="lg">
        {contract && <Details contract={contract} who={who(contract)} />}
      </Modal>
      <DeleteDialog item={dialog?.type === 'delete' && contract} title={t('contracts.deleteContract')} onClose={close} onDelete={c => remove(c.id)}
        message={contract && tx('Delete the contract of {tenant}? Its payments are kept in the records.', { tenant: who(contract).tenant })} />
    </div>
  )
}
