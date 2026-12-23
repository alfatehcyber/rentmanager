import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, CalendarClock, CheckCircle, DollarSign, Edit2, Eye, HandCoins, Plus, Printer, Trash2 } from 'lucide-react'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import PrintSheet from '../components/PrintSheet'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, DeleteDialog, DetailList, Field, Form, IconButton, Input, Notice, PageHeader, Pills, Select, Textarea } from '../components/ui'
import { formatCurrency, formatCurrencyShort, generateReceiptNumber } from '../lib/currency'
import { currentMonth, formatDate, formatMonth, todayISO } from '../lib/dates'
import { tx } from '../lib/i18n'
import { PAYMENT_TYPES, byId, invoiceNumber } from '../lib/labels'
import { balanceOf, isDue, isUnpaid, receivedOf, sumBy, totalDue, totalReceived } from '../lib/payments'
import { receivePayment } from '../lib/workflow'

const FILTERS = {
  due: ['Due now', p => isDue(p)],
  upcoming: ['Upcoming', p => isUnpaid(p) && !isDue(p)],
  received: ['Received', p => receivedOf(p) > 0],
  closed: ['Cancelled', p => ['cancelled', 'refunded'].includes(p.status)],
  all: ['All', () => true]
}

// Debts oldest first, everything else newest first.
const sorters = {
  due: (a, b) => a.payment_month.localeCompare(b.payment_month),
  upcoming: (a, b) => a.payment_month.localeCompare(b.payment_month),
  received: (a, b) => (b.payment_date || '').localeCompare(a.payment_date || ''),
  closed: (a, b) => b.payment_month.localeCompare(a.payment_month),
  all: (a, b) => b.payment_month.localeCompare(a.payment_month)
}

export function ReceiveForm({ payment, who, onDone, onClose }) {
  const balance = balanceOf(payment)
  const [amount, setAmount] = useState(balance)
  const [date, setDate] = useState(todayISO())

  return (
    <Form variant="success" submitLabel={tx('Confirm payment')} onCancel={onClose} onSubmit={async () => {
      const saved = await receivePayment(payment.id, Number(amount), date)
      toast.success(tx(saved.status === 'paid' ? 'Paid in full.' : 'Partial payment recorded.'))
      onDone(saved)
    }}>
      <DetailList items={[
        [tx('Tenant'), who.tenant], [tx('Room'), who.room],
        [tx('Period'), formatMonth(payment.payment_month)],
        [tx('Amount due'), formatCurrency(payment.amount)],
        payment.amount_paid > 0 && [tx('Already received'), formatCurrency(payment.amount_paid)],
        [tx('Balance'), formatCurrency(balance)]
      ]} />
      <Field label={tx('Amount received')} required hint={tx('Enter less than the balance to record a partial payment.')}>
        <Input type="number" value={amount} onChange={e => setAmount(e.target.value)} min="0.01" max={balance} step="0.01" required />
      </Field>
      <Field label={tx('Payment date')} required>
        <Input type="date" value={date} onChange={e => setDate(e.target.value)} max={todayISO()} required />
      </Field>
    </Form>
  )
}

export function Receipt({ payment, who, onClose }) {
  return (
    <PrintSheet title={tx('Payment receipt')} number={generateReceiptNumber(payment.id)} onClose={onClose}
      lines={[
        [tx('Received from'), who.tenant], [tx('Room'), who.room],
        [tx('For'), `${tx(PAYMENT_TYPES[payment.payment_type])}, ${formatMonth(payment.payment_month)}`],
        [tx('Payment date'), formatDate(payment.payment_date)],
        [tx('Reference'), <span key="ref" dir="ltr">{payment.reference_number || '-'}</span>],
        [tx('Amount due'), formatCurrency(payment.amount)],
        balanceOf(payment) > 0 && [tx('Balance still due'), formatCurrency(balanceOf(payment))]
      ]}
      total={[tx('Total received'), formatCurrency(receivedOf(payment))]} footer={tx('Thank you for your payment.')} />
  )
}

function AddForm({ contracts, payments, invoices, describe, insert, onDone, onClose }) {
  const [form, setForm] = useState({
    contract_id: '', payment_type: 'rent', month: currentMonth(), amount: '', received: '', date: todayISO(), invoice_id: '', notes: ''
  })
  const set = patch => setForm(prev => ({ ...prev, ...patch }))
  const existing = form.payment_type === 'rent' && payments.find(p =>
    p.contract_id === form.contract_id && p.payment_type === 'rent' &&
    p.payment_month.slice(0, 7) === form.month && !['cancelled', 'refunded'].includes(p.status))

  async function save() {
    const contract = contracts.find(c => c.id === form.contract_id)
    const received = Number(form.received) || 0
    const row = await insert({
      contract_id: contract.id, tenant_id: contract.tenant_id, room_id: contract.room_id,
      payment_type: form.payment_type, payment_month: `${form.month}-01`, amount: Number(form.amount),
      is_advance: received > 0 && form.month > currentMonth(),
      invoice_id: form.invoice_id || null, notes: form.notes.trim() || null
    })
    if (received > 0) await receivePayment(row.id, received, form.date)
    toast.success(tx('Payment recorded'))
    onDone()
  }

  return (
    <Form submitLabel={tx('Save')} onCancel={onClose} onSubmit={save} disabled={Boolean(existing)}>
      <Field label={tx('Contract')} required>
        <Select value={form.contract_id} required onChange={e => {
          const contract = contracts.find(c => c.id === e.target.value)
          set({ contract_id: e.target.value, invoice_id: '', amount: form.payment_type === 'rent' && contract ? contract.monthly_rent : form.amount })
        }}>
          <option value="">{tx('Select contract')}</option>
          {contracts.map(c => <option key={c.id} value={c.id}>{describe(c)} ({formatCurrencyShort(c.monthly_rent)})</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={tx('Type')} required>
          <Select value={form.payment_type} onChange={e => set({ payment_type: e.target.value })}>
            {Object.entries(PAYMENT_TYPES).filter(([v]) => v !== 'deposit').map(([v, label]) => <option key={v} value={v}>{tx(label)}</option>)}
          </Select>
        </Field>
        <Field label={tx('Month')} required>
          <Input type="month" value={form.month} onChange={e => set({ month: e.target.value })} required />
        </Field>
      </div>
      {existing && (
        <Notice tone="yellow">{tx('This month is already in the list ({status}). Close this window and use "Receive payment" on it.', { status: statusLabel(existing.status) })}</Notice>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Field label={tx('Amount due')} required>
          <Input type="number" value={form.amount} onChange={e => set({ amount: e.target.value })} min="0.01" step="0.01" required />
        </Field>
        <Field label={tx('Amount received')} hint={tx('Leave empty if not paid yet')}>
          <Input type="number" value={form.received} onChange={e => set({ received: e.target.value })} min="0" max={form.amount || undefined} step="0.01" />
        </Field>
        <Field label={tx('Payment date')}>
          <Input type="date" value={form.date} onChange={e => set({ date: e.target.value })} max={todayISO()} required disabled={!Number(form.received)} />
        </Field>
      </div>
      <Field label={tx('Invoice')}>
        <Select value={form.invoice_id} onChange={e => set({ invoice_id: e.target.value })}>
          <option value="">{tx('None')}</option>
          {invoices.filter(i => i.contract_id === form.contract_id && i.status !== 'cancelled').map(i => <option key={i.id} value={i.id}>{invoiceNumber(i)}</option>)}
        </Select>
      </Field>
      <Field label={tx('Notes')}><Textarea value={form.notes} onChange={e => set({ notes: e.target.value })} /></Field>
    </Form>
  )
}

function EditForm({ payment, invoices, update, onClose }) {
  const [form, setForm] = useState({
    status: payment.status, amount: payment.amount, payment_date: payment.payment_date || '',
    invoice_id: payment.invoice_id || '', notes: payment.notes || ''
  })
  const set = patch => setForm(prev => ({ ...prev, ...patch }))
  const hasMoney = receivedOf(payment) > 0
  // Money is added with "Receive payment"; here a mistake can be undone.
  const statuses = [...new Set([payment.status, ...(hasMoney ? ['pending', 'refunded'] : []), 'cancelled'])]

  return (
    <Form submitLabel={tx('Save')} onCancel={onClose} onSubmit={async () => {
      await update(payment.id, {
        status: form.status, amount: Number(form.amount), invoice_id: form.invoice_id || null, notes: form.notes.trim() || null,
        ...(hasMoney && { payment_date: form.payment_date })
      })
      toast.success(tx('Payment updated'))
      onClose()
    }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={tx('Status')}>
          <Select value={form.status} onChange={e => set({ status: e.target.value })}>
            {statuses.map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </Select>
        </Field>
        <Field label={tx('Amount due')} required>
          <Input type="number" value={form.amount} onChange={e => set({ amount: e.target.value })} min={payment.amount_paid || 0.01} step="0.01" required />
        </Field>
        {hasMoney && (
          <Field label={tx('Payment date')} required>
            <Input type="date" value={form.payment_date} onChange={e => set({ payment_date: e.target.value })} max={todayISO()} required />
          </Field>
        )}
        <Field label={tx('Invoice')}>
          <Select value={form.invoice_id} onChange={e => set({ invoice_id: e.target.value })}>
            <option value="">{tx('None')}</option>
            {invoices.filter(i => i.contract_id === payment.contract_id && (i.status !== 'cancelled' || i.id === payment.invoice_id)).map(i => <option key={i.id} value={i.id}>{invoiceNumber(i)}</option>)}
          </Select>
        </Field>
      </div>
      {hasMoney && form.status === 'pending' && (
        <Notice tone="yellow">{tx('This clears the {amount} already recorded as received.', { amount: formatCurrency(payment.amount_paid) })}</Notice>
      )}
      <Field label={tx('Notes')}><Textarea value={form.notes} onChange={e => set({ notes: e.target.value })} /></Field>
    </Form>
  )
}

export default function Payments() {
  const { t } = useLanguage()
  const { data: contracts } = useSupabase('contracts', { includeDeleted: true })
  const { data: tenants } = useSupabase('tenants', { includeDeleted: true })
  const { data: rooms } = useSupabase('rooms', { includeDeleted: true })
  const { data: invoices } = useSupabase('invoices')
  const { data: payments, loading, insert, update, remove } = useSupabase('payments')
  const [filter, setFilter] = useState('due')
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)
  const payment = dialog?.payment

  const tenantOf = useMemo(() => byId(tenants), [tenants])
  const roomOf = useMemo(() => byId(rooms), [rooms])
  const invoiceOf = useMemo(() => byId(invoices), [invoices])
  const who = row => ({ tenant: tenantOf[row.tenant_id]?.full_name || '-', room: roomOf[row.room_id]?.room_number || '-' })
  const describe = row => { const w = who(row); return `${w.tenant} - ${w.room}` }

  const rows = useMemo(() => payments.filter(FILTERS[filter][1]).sort(sorters[filter]), [payments, filter])
  const activeContracts = contracts.filter(c => c.status === 'active' && !c.deleted_at)

  const columns = [
    { key: 'tenant_id', label: t('payments.tenant'), searchValue: r => who(r).tenant, render: (_, r) => <span className="font-medium">{who(r).tenant}</span> },
    { key: 'room_id', label: t('payments.room'), searchValue: r => who(r).room, render: (_, r) => who(r).room },
    { key: 'payment_month', label: t('payments.month'), searchValue: r => `${r.payment_month} ${formatMonth(r.payment_month)}`, render: v => formatMonth(v) },
    { key: 'payment_type', label: t('payments.paymentType'), searchValue: r => tx(PAYMENT_TYPES[r.payment_type]), render: v => tx(PAYMENT_TYPES[v]) },
    { key: 'amount', label: t('payments.amount'), searchValue: r => r.amount, render: v => <span className="font-medium">{formatCurrency(v)}</span> },
    { id: 'balance', key: 'amount_paid', label: tx('Balance'), render: (_, r) => (balanceOf(r) ? formatCurrency(balanceOf(r)) : '-') },
    { key: 'status', label: t('payments.status'), searchValue: r => statusLabel(r.status), render: v => <StatusBadge status={v} /> },
    { key: 'payment_date', label: t('payments.paymentDate'), render: v => formatDate(v) },
    { key: 'reference_number', label: t('payments.referenceNumber'), render: v => <span className="font-mono text-xs text-gray-600" dir="ltr">{v || '-'}</span>, searchValue: r => r.reference_number },
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => (
        <div className="flex gap-0.5">
          {isUnpaid(r) && <IconButton icon={HandCoins} color="green" label={tx('Receive payment')} onClick={() => setDialog({ type: 'receive', payment: r })} />}
          {receivedOf(r) > 0 && <IconButton icon={Printer} color="blue" label={tx('Receipt')} onClick={() => setDialog({ type: 'receipt', payment: r })} />}
          <IconButton icon={Eye} label={tx('View details')} onClick={() => setDialog({ type: 'view', payment: r })} />
          {!['cancelled', 'refunded'].includes(r.status) && <IconButton icon={Edit2} color="blue" label={tx('Edit')} onClick={() => setDialog({ type: 'edit', payment: r })} />}
          <IconButton icon={Trash2} color="red" label={tx('Delete')} onClick={() => setDialog({ type: 'delete', payment: r })} />
        </div>
      )
    }
  ]

  return (
    <div className="space-y-4">
      <PageHeader title={t('payments.title')} subtitle={t('payments.subtitle')}>
        <Button icon={Plus} onClick={() => setDialog({ type: 'add' })}>{t('payments.recordPayment')}</Button>
      </PageHeader>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard icon={AlertTriangle} label={tx('Due now')} value={formatCurrency(totalDue(payments))} color="red" />
        <StatCard icon={CheckCircle} label={tx('Collected in total')} value={formatCurrency(totalReceived(payments))} color="green" />
        <StatCard icon={DollarSign} label={tx('Received this month')} value={formatCurrency(totalReceived(payments.filter(p => p.payment_date?.slice(0, 7) === currentMonth())))} color="blue" />
        <StatCard icon={CalendarClock} label={tx('Upcoming')} value={formatCurrency(sumBy(payments.filter(FILTERS.upcoming[1]), balanceOf))} color="yellow" />
      </div>

      <Pills value={filter} onChange={setFilter}
        options={Object.entries(FILTERS).map(([key, [label, test]]) => [key, tx(label), payments.filter(test).length])} />

      {loading ? <Spinner /> : <DataTable key={filter} columns={columns} data={rows} searchPlaceholder={t('payments.searchPlaceholder')} />}

      <Modal isOpen={dialog?.type === 'add'} onClose={close} title={t('payments.recordPayment')} size="lg">
        <AddForm contracts={activeContracts} payments={payments} invoices={invoices} describe={describe} insert={insert} onClose={close} onDone={close} />
      </Modal>
      <Modal isOpen={dialog?.type === 'edit'} onClose={close} title={t('payments.editPayment')} size="lg">
        {payment && <EditForm payment={payment} invoices={invoices} update={update} onClose={close} />}
      </Modal>
      <Modal isOpen={dialog?.type === 'receive'} onClose={close} title={tx('Receive payment')}>
        {payment && <ReceiveForm payment={payment} who={who(payment)} onClose={close}
          onDone={saved => setDialog({ type: 'receipt', payment: saved })} />}
      </Modal>
      <Modal isOpen={dialog?.type === 'view'} onClose={close} title={tx('Payment details')}>
        {payment && <DetailList items={[
          [tx('Reference'), <span key="ref" dir="ltr">{payment.reference_number || '-'}</span>],
          [tx('Tenant'), who(payment).tenant], [tx('Room'), who(payment).room],
          [tx('Type'), tx(PAYMENT_TYPES[payment.payment_type])],
          [tx('Period'), formatMonth(payment.payment_month)],
          [tx('Status'), <StatusBadge key="status" status={payment.status} />],
          [tx('Amount due'), formatCurrency(payment.amount)],
          [tx('Amount received'), formatCurrency(receivedOf(payment))],
          [tx('Balance'), formatCurrency(balanceOf(payment))],
          payment.payment_date && [tx('Payment date'), formatDate(payment.payment_date)],
          payment.invoice_id && [tx('Invoice'), invoiceOf[payment.invoice_id] ? invoiceNumber(invoiceOf[payment.invoice_id]) : '-'],
          payment.is_advance && [tx('Advance payment'), tx('Yes')],
          payment.notes && [tx('Notes'), payment.notes]
        ]} />}
      </Modal>
      {dialog?.type === 'receipt' && (
        <Receipt payment={payment} who={who(payment)} onClose={close} />
      )}
      <DeleteDialog item={dialog?.type === 'delete' && payment} title={t('payments.deletePayment')} onClose={close} onDelete={p => remove(p.id)}
        message={payment && tx('Delete the {amount} record of {tenant} for {month}? It will no longer count in any total.', {
          amount: formatCurrency(payment.amount), tenant: who(payment).tenant, month: formatMonth(payment.payment_month)
        })} />
    </div>
  )
}
