import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { HandCoins, Phone, Printer, Undo2 } from 'lucide-react'
import { useSupabase } from '../hooks/useSupabase'
import { useWorkspace } from '../contexts/WorkspaceContext'
import Modal from '../components/Modal'
import { Button, Form, IconButton, Notice } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { currentMonth, daysUntil, formatDate, formatMonth } from '../lib/dates'
import { tx } from '../lib/i18n'
import { PAYMENT_TYPES, byId } from '../lib/labels'
import { balanceOf, isDue, receivedOf, totalDue, totalReceived } from '../lib/payments'
import { SIZES } from '../lib/workspace'
import { SettleForm } from './Deposits'
import { Receipt, ReceiveForm } from './Payments'

const RECENT = 5

function Total({ label, value, color }) {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
      <p className="text-sm text-gray-500">{label}</p>
      <p className={`text-lg sm:text-2xl font-bold ${color}`}><bdi>{formatCurrency(value)}</bdi></p>
    </div>
  )
}

function Section({ title, children }) {
  return (
    <section>
      <h2 className="text-lg font-bold text-gray-800 mb-2">{title}</h2>
      <ul className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-100">{children}</ul>
    </section>
  )
}

function Row({ title, detail, amount, children }) {
  return (
    <li className="p-4 flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex-1 min-w-36">
        <p className="font-bold text-gray-800">{title}</p>
        <p className="text-sm text-gray-500">{detail}</p>
      </div>
      {amount !== undefined && <p className="font-bold text-gray-800">{formatCurrency(amount)}</p>}
      {children && <div className="flex items-center gap-1">{children}</div>}
    </li>
  )
}

export default function SimpleHome() {
  const { workspace } = useWorkspace()
  const { data: rooms } = useSupabase('rooms', { includeDeleted: true })
  const { data: tenants } = useSupabase('tenants', { includeDeleted: true })
  const { data: contracts } = useSupabase('contracts', { includeDeleted: true })
  const { data: deposits } = useSupabase('deposits')
  const { data: payments, update } = useSupabase('payments')
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)

  const roomOf = useMemo(() => byId(rooms), [rooms])
  const tenantOf = useMemo(() => byId(tenants), [tenants])
  const contractOf = useMemo(() => byId(contracts), [contracts])
  const who = row => ({ tenant: tenantOf[row.tenant_id]?.full_name || '-', room: roomOf[row.room_id]?.room_number || '-' })
  const roomText = row => `${tx('Room')} ${who(row).room}`
  const describe = p => `${roomText(p)}, ${formatMonth(p.payment_month)}${p.payment_type === 'rent' ? '' : `, ${tx(PAYMENT_TYPES[p.payment_type])}`}`

  const due = payments.filter(p => isDue(p)).sort((a, b) => a.payment_month.localeCompare(b.payment_month))
  const received = payments.filter(p => receivedOf(p) > 0)
  const recent = [...received].sort((a, b) => (b.payment_date || '').localeCompare(a.payment_date || '')
    || (b.updated_at || '').localeCompare(a.updated_at || '')).slice(0, RECENT)
  const toReturn = deposits.filter(d => d.status === 'held' && contractOf[d.contract_id]?.status !== 'active')
  const ending = contracts.filter(c => c.status === 'active' && !c.deleted_at && daysUntil(c.end_date) <= 30)
    .sort((a, b) => a.end_date.localeCompare(b.end_date))
  const units = rooms.filter(r => !r.deleted_at).length

  if (!units && !payments.length) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 text-center space-y-4">
        <h1 className="text-xl font-bold text-gray-800">{tx('Welcome')}</h1>
        <p className="text-gray-600">{tx('Add your first room, then its tenant. After that you see here who has to pay.')}</p>
        <Link to="/rooms" className="inline-block px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium">{tx('Go to rooms')}</Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <h1 className="sr-only">{tx('Home')}</h1>
      <div className="grid grid-cols-2 gap-3">
        <Total label={tx('Due now')} value={totalDue(payments)} color={due.length ? 'text-red-600' : 'text-gray-800'} />
        <Total label={tx('Received this month')} value={totalReceived(payments.filter(p => p.payment_date?.slice(0, 7) === currentMonth()))} color="text-green-700" />
      </div>

      {units > SIZES[workspace.size] && (
        <Notice tone="blue">{tx('You now have {count} rooms.', { count: units })} <Link to="/settings" className="underline font-medium">{tx('A larger version may suit you better. Change it in Settings.')}</Link></Notice>
      )}

      <Section title={tx('Who has to pay')}>
        {due.length === 0 && <li className="p-5 text-center text-gray-500">{tx('Nobody owes you anything now.')}</li>}
        {due.map(p => {
          const phone = tenantOf[p.tenant_id]?.phone
          return (
            <Row key={p.id} title={who(p).tenant} detail={describe(p)} amount={balanceOf(p)}>
              {phone && (
                <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} aria-label={tx('Call {name}', { name: who(p).tenant })} className="p-2.5 rounded-lg text-blue-600 hover:bg-blue-50"><Phone className="h-5 w-5" /></a>
              )}
              <Button variant="success" icon={HandCoins} onClick={() => setDialog({ type: 'receive', payment: p })}>{tx('Receive payment')}</Button>
            </Row>
          )
        })}
      </Section>

      {toReturn.length > 0 && (
        <Section title={tx('Deposits to return')}>
          {toReturn.map(d => (
            <Row key={d.id} title={tenantOf[d.tenant_id]?.full_name || '-'} detail={tx('The rental has ended')} amount={d.amount}>
              <Button variant="secondary" onClick={() => setDialog({ type: 'settle', deposit: d })}>{tx('Settle deposit')}</Button>
            </Row>
          ))}
        </Section>
      )}

      {ending.length > 0 && (
        <Section title={tx('Rentals ending soon')}>
          {ending.map(c => <Row key={c.id} title={who(c).tenant} detail={`${roomText(c)}, ${tx('until {date}', { date: formatDate(c.end_date) })}`} />)}
        </Section>
      )}

      {recent.length > 0 && (
        <Section title={tx('Last payments received')}>
          {recent.map(p => (
            <Row key={p.id} title={who(p).tenant} detail={`${describe(p)} (${formatDate(p.payment_date)})`} amount={receivedOf(p)}>
              <IconButton icon={Printer} color="blue" label={tx('Receipt')} onClick={() => setDialog({ type: 'receipt', payment: p })} />
              <IconButton icon={Undo2} color="red" label={tx('Undo payment')} onClick={() => setDialog({ type: 'undo', payment: p })} />
            </Row>
          ))}
        </Section>
      )}

      <Modal isOpen={dialog?.type === 'receive'} onClose={close} title={tx('Receive payment')}>
        {dialog?.payment && <ReceiveForm payment={dialog.payment} who={who(dialog.payment)} onClose={close}
          onDone={saved => setDialog({ type: 'receipt', payment: saved })} />}
      </Modal>
      {dialog?.type === 'receipt' && <Receipt payment={dialog.payment} who={who(dialog.payment)} onClose={close} />}
      <Modal isOpen={dialog?.type === 'undo'} onClose={close} title={tx('Undo payment')} size="sm">
        {dialog?.payment && (
          <Form variant="danger" submitLabel={tx('Undo payment')} onCancel={close} onSubmit={async () => {
            await update(dialog.payment.id, { status: 'pending' })
            toast.success(tx('Payment updated'))
            close()
          }}>
            <p className="text-sm text-gray-700">{who(dialog.payment).tenant}, {describe(dialog.payment)}</p>
            <Notice tone="yellow">{tx('This clears the {amount} already recorded as received.', { amount: formatCurrency(dialog.payment.amount_paid) })}</Notice>
          </Form>
        )}
      </Modal>
      <Modal isOpen={dialog?.type === 'settle'} onClose={close} title={tx('Settle deposit')}>
        {dialog?.deposit && <SettleForm deposit={dialog.deposit} tenant={tenantOf[dialog.deposit.tenant_id]?.full_name || '-'} onDone={close} onClose={close} />}
      </Modal>
    </div>
  )
}
