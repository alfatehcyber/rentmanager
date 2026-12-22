import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  AlertTriangle, ArrowDownCircle, ArrowUpCircle, Banknote, CheckCircle, CheckCircle2, Clock, CreditCard, Edit2, Eye,
  FileText, FileX, Plus, Trash2, UserCheck, Users
} from 'lucide-react'
import { supabase, unwrap } from '../lib/supabase'
import { useSupabase } from '../hooks/useSupabase'
import { useLanguage } from '../contexts/LanguageContext'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import Spinner from '../components/Spinner'
import StatCard from '../components/StatCard'
import StatusBadge from '../components/StatusBadge'
import { Button, DeleteDialog, DetailList, Field, Form, IconButton, Input, PageHeader, Tabs, Textarea } from '../components/ui'
import { formatCurrency } from '../lib/currency'
import { formatDate, formatDateTime, formatMonth } from '../lib/dates'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'
import { PAYMENT_TYPES, byId } from '../lib/labels'
import { isDue, receivedOf, sumBy, totalDue, totalReceived } from '../lib/payments'

const FIELDS = ['full_name', 'phone', 'email', 'nationality', 'id_number', 'emergency_contact', 'notes']

function TenantForm({ tenant, insert, update, onClose }) {
  const { t } = useLanguage()
  const [form, setForm] = useState(Object.fromEntries(FIELDS.map(f => [f, tenant?.[f] || ''])))
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) })
  return (
    <Form submitLabel={tx(tenant ? 'Save' : 'Create')} onCancel={onClose} onSubmit={async () => {
      // Empty optional fields are saved as null: two blank emails are not duplicates.
      const row = Object.fromEntries(FIELDS.map(f => [f, form[f].trim() || null]))
      await (tenant ? update(tenant.id, row) : insert(row))
      toast.success(tx(tenant ? 'Tenant updated' : 'Tenant added'))
      onClose()
    }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={t('tenants.fullName')} required><Input {...bind('full_name')} required pattern=".*\S.*" /></Field>
        <Field label={t('tenants.phone')} required><Input type="tel" {...bind('phone')} required pattern=".*\S.*" /></Field>
        <Field label={t('tenants.email')}><Input type="email" {...bind('email')} /></Field>
        <Field label={t('tenants.nationality')}><Input {...bind('nationality')} /></Field>
        <Field label={t('tenants.idPassport')}><Input {...bind('id_number')} /></Field>
        <Field label={t('tenants.emergencyContact')}><Input {...bind('emergency_contact')} /></Field>
      </div>
      <Field label={t('tenants.notes')}><Textarea {...bind('notes')} /></Field>
    </Form>
  )
}

const ACTIVITIES = {
  contract_signed: ['Contract signed', FileText, 'bg-blue-100 text-blue-600'],
  contract_terminated: ['Contract terminated', FileX, 'bg-red-100 text-red-600'],
  contract_expired: ['Contract expired', Clock, 'bg-gray-100 text-gray-600'],
  payment_made: ['Payment received', CreditCard, 'bg-green-100 text-green-600'],
  deposit_paid: ['Deposit paid', Banknote, 'bg-yellow-100 text-yellow-600'],
  deposit_refunded: ['Deposit refunded', ArrowDownCircle, 'bg-orange-100 text-orange-600'],
  deposit_forfeited: ['Deposit kept', ArrowUpCircle, 'bg-red-100 text-red-600']
}

function TenantDetails({ tenant, contracts, rooms }) {
  const { t } = useLanguage()
  const [tab, setTab] = useState('details')
  const [data, setData] = useState(null)

  useEffect(() => {
    let active = true
    const of = table => supabase.from(table).select('*').eq('tenant_id', tenant.id)
    Promise.all([
      of('tenant_activities').order('created_at', { ascending: false }).then(unwrap),
      of('payments').is('deleted_at', null).order('payment_month', { ascending: false }).then(unwrap),
      of('deposits').then(unwrap)
    ]).then(
      ([activities, payments, deposits]) => { if (active) setData({ activities, payments, deposits }) },
      err => toast.error(errorMessage(err))
    )
    return () => { active = false }
  }, [tenant.id])

  return (
    <div className="space-y-5">
      <Tabs value={tab} onChange={setTab} tabs={[
        ['details', t('common.details')], ['timeline', t('tenants.timeline')], ['financials', t('tenants.financials')]
      ]} />
      {tab === 'details' ? (
        <DetailList items={[
          [t('tenants.phone'), <span key="phone" dir="ltr">{tenant.phone}</span>], [t('tenants.email'), tenant.email],
          [t('tenants.nationality'), tenant.nationality], [t('tenants.idPassport'), tenant.id_number],
          [t('tenants.emergencyContact'), tenant.emergency_contact], [t('tenants.notes'), tenant.notes],
          [t('tenants.registered'), formatDate(tenant.created_at)]
        ]} />
      ) : !data ? <Spinner /> : tab === 'timeline' ? (
        data.activities.length === 0 ? <p className="text-center text-gray-500 text-sm py-8">{tx('No activity yet')}</p> : (
          <ol className="space-y-4">
            {data.activities.map(a => {
              const [label, Icon, color] = ACTIVITIES[a.activity_type] || [a.title, Clock, 'bg-gray-100 text-gray-600']
              return (
                <li key={a.id} className="flex gap-3">
                  <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${color}`}><Icon className="h-4 w-4" /></span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800">{tx(label)}</p>
                    {a.description && <p className="text-xs text-gray-500">{a.description.replace(/^Room /, `${tx('Room')} `)}</p>}
                    <p className="text-xs text-gray-500">{formatDateTime(a.created_at)}</p>
                  </div>
                  {a.amount != null && <p className="text-sm font-semibold text-gray-700">{formatCurrency(a.amount)}</p>}
                </li>
              )
            })}
          </ol>
        )
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard icon={CheckCircle} label={t('tenants.totalPaid')} value={formatCurrency(totalReceived(data.payments))} color="green" />
            <StatCard icon={AlertTriangle} label={tx('Due now')} value={formatCurrency(totalDue(data.payments))} color="red" />
            <StatCard icon={Banknote} label={t('tenants.depositHeld')} value={formatCurrency(sumBy(data.deposits.filter(d => d.status === 'held'), d => Number(d.amount)))} color="yellow" />
            <StatCard icon={ArrowDownCircle} label={t('tenants.depositRefunded')} value={formatCurrency(sumBy(data.deposits, d => Number(d.refund_amount || 0)))} color="blue" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-700 mb-2">{t('nav.contracts')}</h3>
            <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100">
              {contracts.length === 0 && <li className="p-4 text-sm text-gray-500">{t('common.noData')}</li>}
              {contracts.map(c => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-gray-800">{tx('Room')} {rooms[c.room_id]?.room_number || '-'}</p>
                    <p className="text-xs text-gray-500">{formatDate(c.start_date)} - {formatDate(c.end_date)}</p>
                  </div>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-700 mb-2">{t('nav.payments')}</h3>
            <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100">
              {/* Months that are neither due nor paid are only a schedule. */}
              {data.payments.filter(p => isDue(p) || receivedOf(p) > 0).map(p => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="text-gray-700">{tx(PAYMENT_TYPES[p.payment_type])}, {formatMonth(p.payment_month)}</span>
                  <span className="flex items-center gap-3"><span className="font-medium">{formatCurrency(p.amount)}</span><StatusBadge status={p.status} /></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Tenants() {
  const { t } = useLanguage()
  const { data: tenants, loading, insert, update, remove } = useSupabase('tenants')
  const { data: contracts } = useSupabase('contracts')
  const { data: rooms } = useSupabase('rooms', { includeDeleted: true })
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)
  const tenant = dialog?.tenant

  const roomOf = useMemo(() => byId(rooms), [rooms])
  const activeRoom = useMemo(() => Object.fromEntries(contracts.filter(c => c.status === 'active')
    .map(c => [c.tenant_id, roomOf[c.room_id]?.room_number || '-'])), [contracts, roomOf])
  const renting = tenants.filter(p => activeRoom[p.id]).length

  const columns = [
    { key: 'full_name', label: t('tenants.fullName'), searchValue: r => r.full_name, render: v => <span className="font-medium">{v}</span> },
    { key: 'phone', label: t('tenants.phone'), searchValue: r => r.phone, render: v => <span dir="ltr">{v}</span> },
    { key: 'email', label: t('tenants.email'), searchValue: r => r.email, render: v => v || '-' },
    { key: 'nationality', label: t('tenants.nationality'), searchValue: r => r.nationality, render: v => v || '-' },
    {
      id: 'room', key: 'id', label: tx('Current room'), searchValue: r => activeRoom[r.id],
      render: v => (activeRoom[v] ? <span className="inline-flex items-center gap-1 text-green-700 font-medium"><CheckCircle2 className="h-3.5 w-3.5" />{activeRoom[v]}</span> : '-')
    },
    {
      key: 'actions', label: t('common.actions'),
      render: (_, r) => (
        <div className="flex gap-0.5">
          <IconButton icon={Eye} label={tx('View details')} onClick={() => setDialog({ type: 'view', tenant: r })} />
          <IconButton icon={Edit2} color="blue" label={tx('Edit')} onClick={() => setDialog({ type: 'form', tenant: r })} />
          <IconButton icon={Trash2} color="red" disabled={Boolean(activeRoom[r.id])}
            label={activeRoom[r.id] ? tx('End their contract first') : tx('Delete')} onClick={() => setDialog({ type: 'delete', tenant: r })} />
        </div>
      )
    }
  ]

  return (
    <div className="space-y-4">
      <PageHeader title={t('tenants.title')} subtitle={t('tenants.subtitle')}>
        <Button icon={Plus} onClick={() => setDialog({ type: 'form' })}>{t('tenants.addTenant')}</Button>
      </PageHeader>
      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={Users} label={t('dashboard.totalTenants')} value={tenants.length} color="blue" />
        <StatCard icon={UserCheck} label={tx('Renting now')} value={renting} color="green" />
      </div>
      {loading ? <Spinner /> : <DataTable columns={columns} data={tenants} onRowClick={r => setDialog({ type: 'view', tenant: r })} searchPlaceholder={t('tenants.searchPlaceholder')} />}

      <Modal isOpen={dialog?.type === 'form'} onClose={close} title={tenant ? t('tenants.editTenant') : t('tenants.addTenant')} size="lg">
        <TenantForm tenant={tenant} insert={insert} update={update} onClose={close} />
      </Modal>
      <Modal isOpen={dialog?.type === 'view'} onClose={close} title={tenant?.full_name} size="xl">
        {tenant && <TenantDetails tenant={tenant} contracts={contracts.filter(c => c.tenant_id === tenant.id)} rooms={roomOf} />}
      </Modal>
      <DeleteDialog item={dialog?.type === 'delete' && tenant} title={t('tenants.deleteTenant')} onClose={close} onDelete={p => remove(p.id)}
        message={tx('Delete {name}? Old contracts and payments are kept in the records.', { name: tenant?.full_name })} />
    </div>
  )
}
