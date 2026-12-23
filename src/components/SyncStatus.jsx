import { useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, Cloud, CloudOff, CloudUpload, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { useSync } from '../hooks/useSync'
import { formatCurrency } from '../lib/currency'
import { formatDateTime, formatMonth, timeAgo } from '../lib/dates'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'
import { byId } from '../lib/labels'
import { discard, retry, sync } from '../lib/sync'
import Modal from './Modal'
import { Button, IconButton, Notice } from './ui'

const ACTIONS = {
  create_contract: 'New contract', update_contract_terms: 'Contract terms', terminate_contract: 'Terminate contract',
  receive_payment: 'Receive payment', settle_deposit: 'Settle deposit', generate_invoice: 'Create invoice', save_utility_bill: 'Utility bill'
}
const VERBS = { insert: 'Add', update: 'Edit', delete: 'Delete' }
const RECORDS = {
  buildings: 'Building', apartments: 'Apartment', rooms: 'Room', tenants: 'Tenant', payments: 'Payment', contracts: 'Contract',
  invoices: 'Invoice', utility_bills: 'Utility bill', utility_distributions: 'Share of each room', notifications: 'Notification'
}

// What a change is about, so the user can recognise it in the list.
function describe({ name, params }, tables) {
  const title = ACTIONS[name] ? tx(ACTIONS[name]) : `${tx(VERBS[name])}: ${tx(RECORDS[params.table])}`
  const find = (table, id) => tables[table].find(r => r.id === id)
  const payment = name === 'receive_payment' ? find('payments', params.id) : params.table === 'payments' ? params.row ?? find('payments', params.id) : null
  const record = (params.table && find(params.table, params.id)) || params.row || {}
  const contract = find('contracts', params.contract_id ?? params.id) ?? find('deposits', params.id)
  const tenant = byId(tables.tenants)[params.tenant_id ?? payment?.tenant_id ?? record.tenant_id ?? contract?.tenant_id]
  return [title, [
    tenant?.full_name, record.full_name ?? record.name ?? record.room_number ?? record.apartment_number,
    payment?.payment_month && formatMonth(payment.payment_month),
    formatAmount(params.amount ?? params.refund ?? params.bill?.total_amount ?? payment?.amount)
  ].filter(Boolean).join(', ')]
}
const formatAmount = value => (value === undefined ? null : formatCurrency(value))

function Operation({ op, tables, children }) {
  const [title, details] = describe(op, tables)
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="font-medium text-gray-800">{title}</p>
        {details && <p className="text-gray-600">{details}</p>}
        <p className="text-xs text-gray-500">{formatDateTime(op.at)}</p>
        {op.error && <p className="text-red-700 mt-1">{errorMessage(new Error(op.error))}</p>}
      </div>
      {children && <div className="flex shrink-0">{children}</div>}
    </li>
  )
}

export default function SyncStatus() {
  const { offline, syncing, pending, failed, tables, lastSyncedAt } = useSync()
  const [open, setOpen] = useState(false)
  const [discarding, setDiscarding] = useState(null)
  const close = () => { setOpen(false); setDiscarding(null) }

  const [Icon, label, color] = failed.length ? [AlertTriangle, tx('{count} changes need your attention', { count: failed.length }), 'text-red-600']
    : offline ? [CloudOff, tx('Working offline'), 'text-orange-600']
      : pending.length ? [CloudUpload, tx('Uploading changes'), 'text-blue-600']
        : [Cloud, tx('Everything is saved online'), 'text-green-600']
  const count = failed.length || pending.length

  async function act(action) {
    try {
      await action()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={label} aria-label={label} data-testid="sync-status"
        className={`relative p-2 hover:bg-gray-100 rounded-lg ${color}`}>
        <Icon className="h-5 w-5" />
        {count > 0 && (
          <span className={`absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1 ${failed.length ? 'bg-red-600' : 'bg-blue-600'}`}>
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      <Modal isOpen={open} onClose={close} title={tx('Synchronisation')}>
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className={`flex items-center gap-2 font-medium ${color}`}><Icon className="h-5 w-5 shrink-0" />{label}</p>
              {lastSyncedAt && <p className="text-xs text-gray-500 mt-1">{tx('Last update')}: {timeAgo(lastSyncedAt)}</p>}
            </div>
            <Button variant="secondary" icon={RefreshCw} disabled={syncing} onClick={() => act(() => sync({ full: true }))}>{tx(syncing ? 'Updating...' : 'Update now')}</Button>
          </div>
          {offline && <p className="text-sm text-gray-600">{tx('Your data is on this device, so you can keep working. Changes upload by themselves when the internet is back.')}</p>}

          {failed.length > 0 && (
            <section className="space-y-2">
              <Notice>{tx('The server refused these changes, so they are not counted anywhere. Fix the cause and try again, or discard them.')}</Notice>
              <ul className="border border-red-200 rounded-lg divide-y divide-gray-100">
                {failed.map(op => (
                  <Operation key={op.seq} op={op} tables={tables}>
                    {discarding === op.seq ? (
                      <Button variant="danger" onClick={() => act(() => discard(op))}>{tx('Discard for good')}</Button>
                    ) : (
                      <>
                        <IconButton icon={RotateCcw} color="blue" label={tx('Try again')} disabled={offline || syncing} onClick={() => act(() => retry(op))} />
                        <IconButton icon={Trash2} color="red" label={tx('Discard')} onClick={() => setDiscarding(op.seq)} />
                      </>
                    )}
                  </Operation>
                ))}
              </ul>
            </section>
          )}
          {pending.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-gray-700 mb-2">{tx('Waiting to upload')} ({pending.length})</h3>
              <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100">
                {pending.map(op => <Operation key={op.seq} op={op} tables={tables} />)}
              </ul>
            </section>
          )}
        </div>
      </Modal>
    </>
  )
}
