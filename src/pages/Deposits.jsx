import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { ArrowDownCircle, Banknote, HandCoins, XCircle } from 'lucide-react'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import StatusBadge, { statusLabel } from '../components/StatusBadge'
import { DetailList, Field, Form, IconButton, Input, Notice, PageHeader, Textarea } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { formatDate } from '../lib/dates'
import { tx } from '../lib/i18n'
import { byId } from '../lib/labels'
import { sumBy } from '../lib/payments'
import { settleDeposit } from '../lib/workflow'

function SettleForm({ deposit, tenant, contractActive, onDone, onClose }) {
  const [refund, setRefund] = useState(deposit.amount)
  const [notes, setNotes] = useState('')
  const kept = Number(deposit.amount) - Number(refund || 0)
  return (
    <Form submitLabel={tx('Settle deposit')} onCancel={onClose} onSubmit={async () => {
      await settleDeposit(deposit.id, Number(refund), notes.trim())
      toast.success(tx('Deposit settled'))
      await onDone()
    }}>
      {contractActive && <Notice tone="yellow">{tx('The contract is still active. Deposits are normally settled when the tenant leaves.')}</Notice>}
      <DetailList items={[[tx('Tenant'), tenant], [tx('Deposit'), formatCurrency(deposit.amount)]]} />
      <Field label={tx('Amount to refund')} required hint={tx('You keep {amount}. Enter 0 to keep the whole deposit.', { amount: formatCurrency(Math.max(kept, 0)) })}>
        <Input type="number" value={refund} onChange={e => setRefund(e.target.value)} min="0" max={deposit.amount} step="0.01" required />
      </Field>
      <Field label={tx('Reason or notes')} required={kept > 0}>
        <Textarea value={notes} onChange={e => setNotes(e.target.value)} required={kept > 0} />
      </Field>
    </Form>
  )
}

export default function Deposits() {
  const { t } = useLanguage()
  const { data: deposits, loading, refresh } = useSupabase('deposits', { softDelete: false })
  const { data: tenants } = useSupabase('tenants', { includeDeleted: true })
  const { data: contracts } = useSupabase('contracts', { includeDeleted: true })
  const { data: rooms } = useSupabase('rooms', { includeDeleted: true })
  const [settling, setSettling] = useState(null)

  const tenantOf = useMemo(() => byId(tenants), [tenants])
  const contractOf = useMemo(() => byId(contracts), [contracts])
  const roomOf = useMemo(() => byId(rooms), [rooms])
  const tenant = d => tenantOf[d.tenant_id]?.full_name || '-'
  const room = d => roomOf[contractOf[d.contract_id]?.room_id]?.room_number || '-'
  const settled = deposits.filter(d => d.status !== 'held')

  const columns = [
    { key: 'tenant_id', label: tx('Tenant'), searchValue: tenant, render: (_, r) => <span className="font-medium">{tenant(r)}</span> },
    { id: 'room', key: 'contract_id', label: tx('Room'), searchValue: room, render: (_, r) => room(r) },
    { id: 'contract', key: 'contract_id', label: tx('Contract'), render: v => (contractOf[v] ? <StatusBadge status={contractOf[v].status} /> : '-') },
    { key: 'amount', label: tx('Deposit'), searchValue: r => r.amount, render: v => <span className="font-medium">{formatCurrency(v)}</span> },
    { key: 'status', label: tx('Status'), searchValue: r => statusLabel(r.status), render: v => <StatusBadge status={v} /> },
    { key: 'refund_amount', label: tx('Refunded'), render: (v, r) => (r.status === 'held' ? '-' : formatCurrency(v)) },
    { key: 'refund_date', label: tx('Settled on'), render: v => formatDate(v) },
    { key: 'refund_notes', label: tx('Notes'), render: v => <span className="block max-w-56 truncate" title={v || undefined}>{v || '-'}</span> },
    { key: 'actions', label: t('common.actions'), render: (_, r) => r.status === 'held' && <IconButton icon={HandCoins} color="green" label={tx('Settle deposit')} onClick={() => setSettling(r)} /> }
  ]

  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.deposits')} subtitle={tx('Deposits held, refunded and kept')} />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <StatCard icon={Banknote} label={tx('Held')} value={formatCurrency(sumBy(deposits.filter(d => d.status === 'held'), d => Number(d.amount)))} color="blue" />
        <StatCard icon={ArrowDownCircle} label={tx('Refunded')} value={formatCurrency(sumBy(settled, d => Number(d.refund_amount || 0)))} color="green" />
        <StatCard icon={XCircle} label={tx('Kept')} value={formatCurrency(sumBy(settled, d => Number(d.amount) - Number(d.refund_amount || 0)))} color="orange" />
      </div>
      {loading ? <Spinner /> : <DataTable columns={columns} data={deposits} searchPlaceholder={tx('Search deposits...')} />}
      <Modal isOpen={Boolean(settling)} onClose={() => setSettling(null)} title={tx('Settle deposit')}>
        {settling && <SettleForm deposit={settling} tenant={tenant(settling)} contractActive={contractOf[settling.contract_id]?.status === 'active'}
          onClose={() => setSettling(null)} onDone={async () => { await refresh(); setSettling(null) }} />}
      </Modal>
    </div>
  )
}
