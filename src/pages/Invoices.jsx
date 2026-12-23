import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, CheckCircle, Plus, Printer, Receipt, XCircle } from 'lucide-react'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import PrintSheet from '../components/PrintSheet'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { Button, Field, Form, IconButton, Input, PageHeader, Select } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { currentMonth, formatMonth } from '../lib/dates'
import { tx } from '../lib/i18n'
import { byId, invoiceNumber } from '../lib/labels'
import { sumBy } from '../lib/payments'
import { generateInvoice } from '../lib/workflow'

const CHARGES = [
  ['monthly_rent', 'Rent'], ['electricity', 'Electricity'], ['water', 'Water'], ['internet', 'Internet'],
  ['gas', 'Gas'], ['maintenance', 'Maintenance'], ['other_charges', 'Other charges'],
  ['late_fees', 'Late fee'], ['previous_balance', 'Previous balance']
]

function GenerateForm({ contracts, describe, onDone, onClose }) {
  const [contractId, setContractId] = useState('')
  const [month, setMonth] = useState(currentMonth())
  return (
    <Form submitLabel={tx('Create invoice')} onCancel={onClose} onSubmit={async () => {
      const invoice = await generateInvoice(contractId, month)
      toast.success(tx('Invoice created'))
      onDone(invoice)
    }}>
      <Field label={tx('Contract')} required>
        <Select value={contractId} onChange={e => setContractId(e.target.value)} required>
          <option value="">{tx('Select contract')}</option>
          {contracts.map(c => <option key={c.id} value={c.id}>{describe(c)}{c.status !== 'active' && ` (${statusLabel(c.status)})`}</option>)}
        </Select>
      </Field>
      <Field label={tx('Month')} required hint={tx("Includes the month's rent and the room's share of utility bills.")}>
        <Input type="month" value={month} onChange={e => setMonth(e.target.value)} required />
      </Field>
    </Form>
  )
}

export default function Invoices() {
  const { t } = useLanguage()
  const { data: contracts } = useSupabase('contracts')
  const { data: tenants } = useSupabase('tenants', { includeDeleted: true })
  const { data: rooms } = useSupabase('rooms', { includeDeleted: true })
  const { data: invoices, loading, update } = useSupabase('invoices')
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)
  const invoice = dialog?.invoice

  const tenantOf = useMemo(() => byId(tenants), [tenants])
  const roomOf = useMemo(() => byId(rooms), [rooms])
  const tenant = r => tenantOf[r.tenant_id]?.full_name || '-'
  const room = r => roomOf[r.room_id]?.room_number || '-'
  const open = invoices.filter(i => i.status !== 'cancelled')

  const columns = [
    { key: 'invoice_number', label: tx('Invoice'), searchValue: r => r.invoice_number, render: (v, r) => (v ? <span className="font-mono text-xs" dir="ltr">{v}</span> : invoiceNumber(r)) },
    { key: 'tenant_id', label: tx('Tenant'), searchValue: tenant, render: (_, r) => <span className="font-medium">{tenant(r)}</span> },
    { key: 'room_id', label: tx('Room'), searchValue: room, render: (_, r) => room(r) },
    { key: 'billing_month', label: tx('Month'), searchValue: r => `${r.billing_month} ${formatMonth(r.billing_month)}`, render: v => formatMonth(v) },
    { key: 'total_due', label: tx('Total'), searchValue: r => r.total_due, render: v => <span className="font-medium">{formatCurrency(v)}</span> },
    { key: 'remaining_balance', label: tx('Balance'), render: (v, r) => (r.status === 'cancelled' ? '-' : formatCurrency(v)) },
    { key: 'status', label: tx('Status'), searchValue: r => statusLabel(r.status), render: v => <StatusBadge status={v} /> },
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => (
        <div className="flex gap-0.5">
          <IconButton icon={Printer} color="blue" label={tx('View and print')} onClick={() => setDialog({ type: 'view', invoice: r })} />
          {['draft', 'sent', 'overdue'].includes(r.status) && (
            <IconButton icon={XCircle} color="red" label={tx('Cancel invoice')} onClick={() => setDialog({ type: 'cancel', invoice: r })} />
          )}
        </div>
      )
    }
  ]

  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.invoices')} subtitle={tx('Monthly invoices with rent and utilities')}>
        <Button icon={Plus} onClick={() => setDialog({ type: 'add' })}>{tx('Create invoice')}</Button>
      </PageHeader>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard icon={Receipt} label={tx('Invoiced')} value={formatCurrency(sumBy(open, i => Number(i.total_due)))} color="blue" />
        <StatCard icon={CheckCircle} label={tx('Received')} value={formatCurrency(sumBy(open, i => Number(i.paid_amount)))} color="green" />
        <StatCard icon={AlertTriangle} label={tx('Balance')} value={formatCurrency(sumBy(open, i => Number(i.remaining_balance)))} color="red" />
      </div>
      {loading ? <Spinner /> : <DataTable columns={columns} data={invoices} searchPlaceholder={tx('Search invoices...')} />}

      <Modal isOpen={dialog?.type === 'add'} onClose={close} title={tx('Create invoice')}>
        <GenerateForm contracts={contracts} describe={c => `${tenant(c)} - ${room(c)}`} onClose={close}
          onDone={created => setDialog({ type: 'view', invoice: created })} />
      </Modal>
      <Modal isOpen={dialog?.type === 'cancel'} onClose={close} title={tx('Cancel invoice')} size="sm">
        <Form variant="danger" submitLabel={tx('Cancel invoice')} onCancel={close} onSubmit={async () => {
          await update(invoice.id, { status: 'cancelled' })
          toast.success(tx('Invoice cancelled'))
          close()
        }}>
          <p className="text-sm text-gray-700">{tx('Cancel invoice {number}? The payments themselves do not change, and you can create a new invoice for the same month.', { number: invoice && invoiceNumber(invoice) })}</p>
        </Form>
      </Modal>
      {dialog?.type === 'view' && (
        <PrintSheet title={tx('Invoice')} number={invoiceNumber(invoice)} onClose={close}
          lines={[
            [tx('Tenant'), tenant(invoice)], [tx('Room'), room(invoice)], [tx('Period'), formatMonth(invoice.billing_month)],
            [tx('Status'), statusLabel(invoice.status)],
            ...CHARGES.filter(([key]) => Number(invoice[key]) > 0).map(([key, label]) => [tx(label), formatCurrency(invoice[key])]),
            Number(invoice.discount) > 0 && [tx('Discount'), formatCurrency(-invoice.discount)],
            [tx('Total'), formatCurrency(invoice.total_due)],
            Number(invoice.paid_amount) > 0 && [tx('Received'), formatCurrency(invoice.paid_amount)]
          ]}
          total={[tx('Balance due'), formatCurrency(invoice.remaining_balance)]} />
      )}
    </div>
  )
}
