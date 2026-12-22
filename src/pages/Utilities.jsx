import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, CheckCircle, Edit2, Eye, Plus, Trash2, Undo2, Zap } from 'lucide-react'
import { supabase, unwrap } from '../lib/supabase'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, DeleteDialog, DetailList, Field, FilterSelect, Form, IconButton, Input, Notice, PageHeader, Pills, Select, Textarea } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { currentMonth, formatMonth } from '../lib/dates'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'
import { DISTRIBUTION_METHODS, UTILITY_TYPES, byId, utilityName } from '../lib/labels'
import { sumBy } from '../lib/payments'
import { roundTo2, splitAmount } from '../lib/utilities'
import { saveUtilityBill } from '../lib/workflow'

const billStatus = bill => (bill.is_paid ? 'paid' : 'unpaid')

const loadShares = async billId => unwrap(await supabase.from('utility_distributions').select('*').eq('utility_bill_id', billId))

function BillForm({ bill, shares, apartments, rooms, nameOf, apartmentId, onDone, onClose }) {
  const [form, setForm] = useState({
    apartment_id: bill?.apartment_id || apartmentId || '', billing_month: bill?.billing_month.slice(0, 7) || currentMonth(),
    utility_type: bill?.utility_type || 'electricity', custom_name: bill?.custom_name || '', total_amount: bill?.total_amount ?? '',
    distribution_method: bill?.distribution_method || 'equal', occupied_only: bill?.occupied_only ?? true, notes: bill?.notes || ''
  })
  // What the user typed per room: amounts for "manual", percentages for "percentage".
  const [typed, setTyped] = useState(() => Object.fromEntries((shares || []).map(s =>
    [s.room_id, String(bill.distribution_method === 'percentage' ? s.percentage : s.amount)])))
  const set = patch => setForm(prev => ({ ...prev, ...patch }))
  const total = Number(form.total_amount) || 0
  const method = form.distribution_method

  // Rooms already on the bill stay on it even if their tenant has left since.
  const billed = new Set(form.apartment_id === bill?.apartment_id ? shares?.map(s => s.room_id) : [])
  const members = rooms
    .filter(r => r.apartment_id === form.apartment_id && (billed.has(r.id) || (!r.deleted_at && (!form.occupied_only || r.status === 'occupied'))))
    .sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true }))

  const values = members.map(r => Number(typed[r.id]) || 0)
  const typedSum = roundTo2(values.reduce((a, b) => a + b, 0))
  const amounts = method === 'manual' ? values : splitAmount(total, method === 'equal' ? members.map(() => 1) : values)
  const valid = members.length > 0 && total > 0 &&
    (method === 'equal' || (method === 'manual' ? typedSum === roundTo2(total) : typedSum === 100))

  return (
    <Form submitLabel={tx('Save')} onCancel={onClose} disabled={!valid} onSubmit={async () => {
      await saveUtilityBill(bill?.id || null, {
        ...form, billing_month: `${form.billing_month}-01`, total_amount: total, notes: form.notes.trim() || null,
        custom_name: form.utility_type === 'custom' ? form.custom_name.trim() : null
      }, members.map((r, i) => ({
        room_id: r.id, amount: amounts[i], percentage: method === 'percentage' ? values[i] : roundTo2((amounts[i] / total) * 100)
      })))
      toast.success(tx('Bill saved'))
      await onDone()
    }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={tx('Apartment')} required>
          <Select value={form.apartment_id} onChange={e => { set({ apartment_id: e.target.value }); setTyped({}) }} required>
            <option value="">{tx('Select apartment')}</option>
            {apartments.map(a => <option key={a.id} value={a.id}>{nameOf(a.id)}</option>)}
          </Select>
        </Field>
        <Field label={tx('Month')} required><Input type="month" value={form.billing_month} onChange={e => set({ billing_month: e.target.value })} required /></Field>
        <Field label={tx('Type')} required>
          <Select value={form.utility_type} onChange={e => set({ utility_type: e.target.value })}>
            {Object.entries(UTILITY_TYPES).map(([v, label]) => <option key={v} value={v}>{tx(label)}</option>)}
          </Select>
        </Field>
        {form.utility_type === 'custom' && (
          <Field label={tx('Bill name')} required><Input value={form.custom_name} onChange={e => set({ custom_name: e.target.value })} required /></Field>
        )}
        <Field label={tx('Total amount')} required>
          <Input type="number" value={form.total_amount} onChange={e => set({ total_amount: e.target.value })} min="0.01" step="0.01" required />
        </Field>
        <Field label={tx('How to split it')}>
          <Select value={method} onChange={e => { set({ distribution_method: e.target.value }); setTyped({}) }}>
            {Object.entries(DISTRIBUTION_METHODS).map(([v, label]) => <option key={v} value={v}>{tx(label)}</option>)}
          </Select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={form.occupied_only} onChange={e => set({ occupied_only: e.target.checked })} className="h-4 w-4" />
        {tx('Occupied rooms only')}
      </label>

      {form.apartment_id && members.length === 0 && (
        <Notice tone="yellow">{tx(form.occupied_only ? 'This apartment has no occupied rooms.' : 'This apartment has no rooms.')}</Notice>
      )}
      {members.length > 0 && (
        <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 text-sm">
          {members.map((r, i) => (
            <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="font-medium text-gray-700">{tx('Room')} {r.room_number}</span>
              <span className="flex items-center gap-3">
                {method !== 'equal' && (
                  <span className="w-28">
                    <Input type="number" aria-label={`${tx(method === 'manual' ? 'Amount' : 'Percentage')}, ${r.room_number}`} value={typed[r.id] ?? ''}
                      onChange={e => setTyped({ ...typed, [r.id]: e.target.value })} min="0" step="0.01" placeholder={method === 'percentage' ? '%' : '0.00'} />
                  </span>
                )}
                {method !== 'manual' && <span className="text-gray-700">{formatCurrency(valid || method === 'equal' ? amounts[i] : (total * values[i]) / 100)}</span>}
              </span>
            </div>
          ))}
          {method !== 'equal' && (
            <div className={`flex justify-between px-4 py-2.5 font-semibold ${valid ? 'text-green-700' : 'text-red-700'}`}>
              <span>{tx('Total')}</span>
              <span>{method === 'manual' ? `${formatCurrency(typedSum)} / ${formatCurrency(total)}` : `${typedSum}% / 100%`}</span>
            </div>
          )}
        </div>
      )}
      <Field label={tx('Notes')}><Textarea value={form.notes} onChange={e => set({ notes: e.target.value })} rows={2} /></Field>
    </Form>
  )
}

function BillDetails({ bill, apartment, roomOf }) {
  const [shares, setShares] = useState(null)
  useEffect(() => {
    let active = true
    loadShares(bill.id).then(rows => { if (active) setShares(rows) }, err => toast.error(errorMessage(err)))
    return () => { active = false }
  }, [bill.id])

  async function toggle(share) {
    try {
      const paid = !share.is_paid
      const row = unwrap(await supabase.from('utility_distributions')
        .update({ is_paid: paid, paid_amount: paid ? share.amount : 0 }).eq('id', share.id).select().single())
      setShares(list => list.map(s => (s.id === row.id ? row : s)))
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="space-y-4">
      <DetailList items={[
        [tx('Type'), utilityName(bill, tx)], [tx('Apartment'), apartment], [tx('Month'), formatMonth(bill.billing_month)],
        [tx('Total amount'), formatCurrency(bill.total_amount)], [tx('How it is split'), tx(DISTRIBUTION_METHODS[bill.distribution_method])],
        [tx('Paid to the provider'), <StatusBadge key="status" status={billStatus(bill)} />], bill.notes && [tx('Notes'), bill.notes]
      ]} />
      <h3 className="text-sm font-semibold text-gray-700">{tx('Share of each room')}</h3>
      {!shares ? <Spinner /> : (
        <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100 text-sm">
          {shares.length === 0 && <li className="p-4 text-gray-500">{tx('This bill is not split between rooms.')}</li>}
          {shares.map(s => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
              <span className="font-medium text-gray-700">{tx('Room')} {roomOf[s.room_id]?.room_number || '-'}</span>
              <span className="flex items-center gap-3">
                <span>{formatCurrency(s.amount)}</span>
                <StatusBadge status={s.is_paid ? 'paid' : 'unpaid'} />
                <IconButton icon={s.is_paid ? Undo2 : CheckCircle} color={s.is_paid ? 'gray' : 'green'}
                  label={tx(s.is_paid ? 'Mark as unpaid' : 'Mark as paid')} onClick={() => toggle(s)} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function Utilities() {
  const { t } = useLanguage()
  const { data: buildings } = useSupabase('buildings')
  const { data: apartments } = useSupabase('apartments', { includeDeleted: true })
  const { data: rooms } = useSupabase('rooms', { includeDeleted: true })
  const { data: bills, loading, update, remove, refresh } = useSupabase('utility_bills')
  const [building, setBuilding] = useState('')
  const [apartment, setApartment] = useState('')
  const [status, setStatus] = useState('all')
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)
  const bill = dialog?.bill

  const buildingOf = useMemo(() => byId(buildings), [buildings])
  const apartmentOf = useMemo(() => byId(apartments), [apartments])
  const roomOf = useMemo(() => byId(rooms), [rooms])
  const nameOf = id => (apartmentOf[id] ? `${buildingOf[apartmentOf[id].building_id]?.name || '-'} - ${apartmentOf[id].apartment_number}` : '-')
  const inPlace = useMemo(() => bills.filter(b =>
    (!apartment || b.apartment_id === apartment) && (!building || apartmentOf[b.apartment_id]?.building_id === building)
  ), [bills, building, apartment, apartmentOf])
  const rows = useMemo(() => inPlace.filter(b => status === 'all' || billStatus(b) === status)
    .sort((a, b) => b.billing_month.localeCompare(a.billing_month)), [inPlace, status])
  const total = list => formatCurrency(sumBy(list, b => Number(b.total_amount)))
  const unpaid = inPlace.filter(b => !b.is_paid)
  const currentApartments = apartments.filter(a => !a.deleted_at)

  async function openEdit(row) {
    try {
      setDialog({ type: 'form', bill: row, shares: await loadShares(row.id) })
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function togglePaid(row) {
    try {
      await update(row.id, { is_paid: !row.is_paid })
      toast.success(tx(row.is_paid ? 'Bill marked as unpaid' : 'Bill marked as paid'))
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const columns = [
    { key: 'utility_type', label: tx('Type'), searchValue: r => utilityName(r, tx), render: (_, r) => <span className="font-medium">{utilityName(r, tx)}</span> },
    { key: 'billing_month', label: tx('Month'), searchValue: r => `${r.billing_month} ${formatMonth(r.billing_month)}`, render: v => formatMonth(v) },
    { key: 'apartment_id', label: tx('Apartment'), searchValue: r => nameOf(r.apartment_id), render: v => nameOf(v) },
    { key: 'total_amount', label: tx('Total amount'), searchValue: r => r.total_amount, render: v => <span className="font-medium">{formatCurrency(v)}</span> },
    { key: 'distribution_method', label: tx('How it is split'), render: v => tx(DISTRIBUTION_METHODS[v]) },
    { key: 'is_paid', label: tx('Status'), searchValue: r => statusLabel(billStatus(r)), render: (_, r) => <StatusBadge status={billStatus(r)} /> },
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => (
        <div className="flex gap-0.5">
          <IconButton icon={r.is_paid ? Undo2 : CheckCircle} color={r.is_paid ? 'gray' : 'green'} label={tx(r.is_paid ? 'Mark as unpaid' : 'Mark as paid')} onClick={() => togglePaid(r)} />
          <IconButton icon={Eye} label={tx('View details')} onClick={() => setDialog({ type: 'view', bill: r })} />
          <IconButton icon={Edit2} color="blue" label={tx('Edit')} onClick={() => openEdit(r)} />
          <IconButton icon={Trash2} color="red" label={tx('Delete')} onClick={() => setDialog({ type: 'delete', bill: r })} />
        </div>
      )
    }
  ]

  return (
    <div className="space-y-4">
      <PageHeader title={t('utilities.title')} subtitle={t('utilities.subtitle')}>
        <Button icon={Plus} onClick={() => setDialog({ type: 'form' })}>{t('utilities.addUtilityBill')}</Button>
      </PageHeader>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard icon={Zap} label={tx('This month')} value={total(inPlace.filter(b => b.billing_month.slice(0, 7) === currentMonth()))} color="blue" />
        <StatCard icon={AlertTriangle} label={tx('Unpaid')} value={total(unpaid)} color="red" />
        <StatCard icon={CheckCircle} label={tx('Paid')} value={total(inPlace.filter(b => b.is_paid))} color="green" />
      </div>
      <div className="flex flex-wrap gap-3">
        <FilterSelect label={tx('Building')} value={building} onChange={e => { setBuilding(e.target.value); setApartment('') }}>
          <option value="">{t('rooms.allBuildings')}</option>
          {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </FilterSelect>
        <FilterSelect label={tx('Apartment')} value={apartment} onChange={e => setApartment(e.target.value)}>
          <option value="">{t('rooms.allApartments')}</option>
          {currentApartments.filter(a => !building || a.building_id === building).map(a => <option key={a.id} value={a.id}>{nameOf(a.id)}</option>)}
        </FilterSelect>
      </div>
      <Pills value={status} onChange={setStatus} options={[['all', tx('All'), inPlace.length], ['unpaid', tx('Unpaid'), unpaid.length], ['paid', tx('Paid'), inPlace.length - unpaid.length]]} />
      {loading ? <Spinner /> : <DataTable key={status} columns={columns} data={rows} searchPlaceholder={t('utilities.searchPlaceholder')} />}

      <Modal isOpen={dialog?.type === 'form'} onClose={close} title={bill ? t('utilities.editUtilityBill') : t('utilities.addUtilityBill')} size="lg">
        <BillForm bill={bill} shares={dialog?.shares} apartments={currentApartments} rooms={rooms} nameOf={nameOf} apartmentId={apartment}
          onClose={close} onDone={async () => { await refresh(); close() }} />
      </Modal>
      <Modal isOpen={dialog?.type === 'view'} onClose={close} title={tx('Bill details')} size="lg">
        {bill && <BillDetails bill={bill} apartment={nameOf(bill.apartment_id)} roomOf={roomOf} />}
      </Modal>
      <DeleteDialog item={dialog?.type === 'delete' && bill} title={t('utilities.deleteUtility')} onClose={close} onDelete={b => remove(b.id)}
        message={bill && tx('Delete the {type} bill for {month} and its room shares? This cannot be undone.', { type: utilityName(bill, tx), month: formatMonth(bill.billing_month) })} />
    </div>
  )
}
