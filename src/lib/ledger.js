import { newId } from './ids'
import { rentPeriodCount } from './dates'
import { isUnpaid, receivedOf, sumBy } from './payments'

// The rules of the database (supabase/v2_upgrade.sql, offline_sync.sql), repeated for the copy on
// the device so that work goes on without internet. The server checks every change again when it
// arrives; what it decides replaces the result computed here.

export const TABLES = [
  'buildings', 'apartments', 'rooms', 'tenants', 'contracts', 'payments', 'deposits', 'invoices',
  'utility_bills', 'utility_distributions', 'tenant_activities', 'notifications'
]

export const emptyTables = () => Object.fromEntries(TABLES.map(t => [t, []]))

const alive = r => !r.deleted_at
const closed = p => ['cancelled', 'refunded'].includes(p.status)
const monthStart = date => `${date.slice(0, 7)}-01`
const cents = n => Math.round(Number(n || 0) * 100) / 100

function addMonths(monthDate, count) {
  const [y, m] = monthDate.split('-').map(Number)
  const total = y * 12 + (m - 1) + count
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`
}

function fail(message) { throw new Error(message) }

const DEFAULTS = {
  apartments: { floor_number: 1, num_rooms: 1, num_bathrooms: 1, has_electricity: true, has_water: true, has_internet: false, is_furnished: false },
  rooms: { monthly_rent: 0, status: 'available' },
  payments: { status: 'pending', payment_type: 'rent', amount_paid: 0, is_advance: false, payment_date: null, invoice_id: null, reference_number: null }
}

// Same fields as the unique indexes; the names select the message in errors.js.
const UNIQUE = {
  tenants: [['uq_tenants_owner_phone', r => r.phone], ['uq_tenants_owner_email', r => r.email?.toLowerCase()]],
  apartments: [['uq_apartments_number', r => `${r.building_id} ${r.apartment_number}`]],
  rooms: [['uq_rooms_number', r => `${r.apartment_id} ${r.room_number}`]],
  utility_bills: [['uq_utility_bills_period', r => [r.apartment_id, r.utility_type, monthStart(r.billing_month), r.custom_name?.toLowerCase() || ''].join(' ')]]
}

const INVOICE_CHARGES = ['monthly_rent', 'electricity', 'water', 'internet', 'gas', 'maintenance', 'other_charges']

function withTotals(invoice) {
  const charges = cents(sumBy(INVOICE_CHARGES, key => Number(invoice[key] || 0)))
  const due = cents(charges - Number(invoice.discount || 0) + Number(invoice.late_fees || 0) + Number(invoice.previous_balance || 0))
  return { ...invoice, total_charges: charges, total_due: due, remaining_balance: cents(due - Number(invoice.paid_amount || 0)) }
}

// Works on a shallow copy and replaces rows instead of changing them, so the caller's data stays
// as it was when a rule stops the change halfway.
class Draft {
  constructor(tables, { id, at, user_id }) {
    this.tables = { ...tables }
    this.at = at
    this.id = id
    this.user_id = user_id
  }

  get(table, id) { return this.tables[table].find(r => r.id === id) }

  need(table, id, message) {
    const row = this.get(table, id)
    return row && alive(row) ? row : fail(message)
  }

  add(table, row) {
    const full = { ...DEFAULTS[table], ...row, user_id: this.user_id, created_at: this.at, updated_at: this.at, deleted_at: null }
    this.check(table, full)
    this.tables[table] = [full, ...this.tables[table]]
    return full
  }

  set(table, id, changes) {
    let next
    this.tables[table] = this.tables[table].map(r => (r.id === id ? (next = { ...r, ...changes, updated_at: this.at }) : r))
    this.check(table, next)
    return next
  }

  drop(table, test) { this.tables[table] = this.tables[table].filter(r => !test(r)) }

  check(table, row) {
    if (!alive(row)) return
    for (const [name, key] of UNIQUE[table] || []) {
      const value = key(row)
      if (value && this.tables[table].some(r => r.id !== row.id && alive(r) && key(r) === value)) fail(name)
    }
  }

  activity(row, type, title, description, amount = null) {
    this.tables.tenant_activities = [{
      id: `${this.id}-${type}`, tenant_id: row.tenant_id, user_id: this.user_id, activity_type: type, title, description, amount, created_at: this.at
    }, ...this.tables.tenant_activities]
  }

  // Payments follow validate_payment() and update_invoice_on_payment().
  payment(row, before) {
    const p = { ...row, payment_month: monthStart(row.payment_month) }
    if (!(Number(p.amount) > 0)) fail('Payment amount must be greater than zero')
    if (!before && this.get('contracts', p.contract_id)?.status !== 'active') fail('Payments can only be recorded for active contracts.')
    const moved = !before || p.payment_month !== before.payment_month || p.payment_type !== before.payment_type || closed(before)
    if (p.payment_type === 'rent' && !closed(p) && alive(p) && moved && this.tables.payments.some(o => o.id !== p.id &&
      o.contract_id === p.contract_id && o.payment_month === p.payment_month && o.payment_type === 'rent' && !closed(o) && alive(o))) {
      fail('A payment for this billing period already exists')
    }
    if (p.status === 'partially_paid' && Number(p.amount_paid) >= Number(p.amount)) p.status = 'paid'
    if (p.status === 'paid') p.amount_paid = Number(p.amount)
    if (p.status === 'partially_paid' && !(p.amount_paid > 0)) fail('A partial payment needs the amount received')
    if (['pending', 'late'].includes(p.status)) Object.assign(p, { amount_paid: 0, payment_date: null })
    else if (!closed(p)) p.payment_date ||= this.at.slice(0, 10)

    if (before) this.set('payments', p.id, p)
    else this.add('payments', p)
    for (const invoice of new Set([p.invoice_id, before?.invoice_id])) if (invoice) this.recalculate(invoice)
    return p
  }

  recalculate(invoiceId) {
    const invoice = this.get('invoices', invoiceId)
    if (!invoice) return
    const received = cents(sumBy(this.tables.payments.filter(p => p.invoice_id === invoiceId && alive(p)), receivedOf))
    const status = invoice.status === 'cancelled' ? 'cancelled'
      : received >= invoice.total_due && received > 0 ? 'paid'
        : received > 0 ? 'partial'
          : ['paid', 'partial'].includes(invoice.status) ? 'sent' : invoice.status
    this.set('invoices', invoiceId, withTotals({ ...invoice, paid_amount: received, status }))
  }

  closeContract(contract, status, reason, today) {
    this.set('contracts', contract.id, { status, notes: [contract.notes, reason].filter(Boolean).join('\n') || null })
    for (const p of this.tables.payments) {
      if (p.contract_id === contract.id && p.status === 'pending' && alive(p) && p.payment_month > monthStart(today)) {
        this.set('payments', p.id, { status: 'cancelled' })
      }
    }
    const room = this.get('rooms', contract.room_id)
    if (room?.status === 'occupied' && !this.tables.contracts.some(c => c.room_id === room.id && c.status === 'active')) {
      this.set('rooms', room.id, { status: 'available' })
    }
  }
}

const DELETE_RULES = {
  buildings: ['apartments', (r, id) => r.building_id === id && alive(r), 'Cannot delete building: it still contains apartments.'],
  apartments: ['rooms', (r, id) => r.apartment_id === id && alive(r), 'Cannot delete apartment: it still contains rooms.'],
  rooms: ['contracts', (r, id) => r.room_id === id && r.status === 'active', 'Cannot delete room: it has an active contract.'],
  tenants: ['contracts', (r, id) => r.tenant_id === id && r.status === 'active', 'Cannot delete tenant: they have an active contract.'],
  contracts: ['contracts', (r, id) => r.id === id && r.status === 'active', 'Cannot delete an active contract. Terminate it first.']
}

const ACTIONS = {
  insert(d, { table, row }) {
    if (table === 'payments') d.payment({ ...DEFAULTS.payments, ...row })
    else d.add(table, row)
  },

  update(d, { table, id, row }) {
    const before = d.need(table, id, 'This record no longer exists')
    if (table === 'payments') d.payment({ ...before, ...row }, before)
    else if (table === 'invoices') d.set(table, id, withTotals({ ...before, ...row }))
    else d.set(table, id, row)
  },

  delete(d, { table, id }) {
    const [child, test, message] = DELETE_RULES[table] || []
    if (child && d.tables[child].some(r => test(r, id))) fail(message)
    if (table === 'utility_bills') {
      d.drop('utility_bills', r => r.id === id)
      d.drop('utility_distributions', r => r.utility_bill_id === id)
      return
    }
    const row = d.get(table, id)
    if (!row) return
    d.set(table, id, { deleted_at: d.at })
    if (table === 'payments' && row.invoice_id) d.recalculate(row.invoice_id)
  },

  create_contract(d, p) {
    const room = d.need('rooms', p.room_id, 'Room not found')
    const tenant = d.need('tenants', p.tenant_id, 'Tenant not found')
    if (room.status === 'maintenance') fail('This room is not available.')
    if (!(p.monthly_rent > 0)) fail('Monthly rent must be greater than zero.')
    if (!(p.end_date > p.start_date)) fail('End date must be after start date')
    const active = d.tables.contracts.filter(c => c.status === 'active' && alive(c))
    if (active.some(c => c.tenant_id === tenant.id)) fail('This tenant already has an active contract.')
    if (active.some(c => c.room_id === room.id && c.start_date <= p.end_date && c.end_date >= p.start_date)) {
      fail('This room already has an active contract for this period')
    }
    const link = { tenant_id: tenant.id, room_id: room.id }
    d.add('contracts', {
      ...link, id: p.ids.contract, start_date: p.start_date, end_date: p.end_date, monthly_rent: p.monthly_rent,
      deposit_amount: p.deposit_amount, notes: p.notes, status: 'active'
    })
    d.tables.payments = [...p.ids.payments.map((id, n) => ({
      ...DEFAULTS.payments, ...link, id, contract_id: p.ids.contract, user_id: d.user_id, amount: p.monthly_rent, notes: null,
      payment_month: addMonths(monthStart(p.start_date), n), created_at: d.at, updated_at: d.at, deleted_at: null
    })), ...d.tables.payments]
    d.set('rooms', room.id, { status: 'occupied' })
    d.activity(link, 'contract_signed', 'Contract Signed', `Room ${room.room_number}`, p.monthly_rent)
    if (p.deposit_amount > 0) {
      d.add('deposits', { id: p.ids.deposit, tenant_id: tenant.id, contract_id: p.ids.contract, amount: p.deposit_amount, status: 'held', refund_amount: 0 })
      d.activity(link, 'deposit_paid', 'Deposit Paid', `Room ${room.room_number}`, p.deposit_amount)
    }
  },

  update_contract_terms(d, p) {
    const before = d.need('contracts', p.id, 'Contract not found')
    if (!(p.monthly_rent > 0)) fail('Monthly rent must be greater than zero.')
    if (Number(p.deposit_amount || 0) !== Number(before.deposit_amount || 0)) {
      const deposit = d.tables.deposits.find(x => x.contract_id === p.id)
      if (deposit && deposit.status !== 'held') fail('This deposit has already been settled and cannot be changed')
      if (!p.deposit_amount) d.drop('deposits', x => x.contract_id === p.id)
      else if (deposit) d.set('deposits', deposit.id, { amount: p.deposit_amount })
      else d.add('deposits', { id: p.deposit_id, tenant_id: before.tenant_id, contract_id: p.id, amount: p.deposit_amount, status: 'held', refund_amount: 0 })
    }
    d.set('contracts', p.id, { monthly_rent: p.monthly_rent, deposit_amount: p.deposit_amount || 0, notes: p.notes })
    if (p.monthly_rent === Number(before.monthly_rent)) return
    for (const x of d.tables.payments) {
      if (x.contract_id === p.id && x.payment_type === 'rent' && x.status === 'pending' && alive(x) && x.payment_month > monthStart(p.today)) {
        d.set('payments', x.id, { amount: p.monthly_rent })
      }
    }
  },

  terminate_contract(d, p) {
    const contract = d.need('contracts', p.id, 'Contract not found')
    if (contract.status !== 'active') fail('Only an active contract can be closed')
    d.closeContract(contract, 'terminated', p.reason, p.today)
    const room = d.get('rooms', contract.room_id)
    d.activity(contract, 'contract_terminated', 'Contract Terminated', [`Room ${room?.room_number}`, p.reason].filter(Boolean).join('. '))
  },

  receive_payment(d, { id, amount, date }) {
    const before = d.need('payments', id, 'Payment not found')
    if (!isUnpaid(before)) fail('This payment is already settled')
    if (!(amount > 0)) fail('Enter a valid amount')
    if (cents(amount) > cents(before.amount - before.amount_paid)) fail('Amount exceeds the balance due')
    d.payment({ ...before, amount_paid: cents(Number(before.amount_paid) + amount), status: 'partially_paid', payment_date: date }, before)
    d.activity(before, 'payment_made', 'Payment Received', before.reference_number, amount)
  },

  settle_deposit(d, { id, refund, notes, date }) {
    const deposit = d.get('deposits', id) || fail('Deposit not found')
    if (deposit.status !== 'held') fail('This deposit has already been settled')
    if (!(refund >= 0 && refund <= Number(deposit.amount))) fail('The refund must be between zero and the deposit amount')
    const status = refund === 0 ? 'forfeited' : refund < Number(deposit.amount) ? 'partially_refunded' : 'refunded'
    d.set('deposits', id, { refund_amount: refund, refund_date: date, refund_notes: notes, status })
    const [type, title] = refund === 0 ? ['deposit_forfeited', 'Deposit Forfeited'] : ['deposit_refunded', 'Deposit Refunded']
    d.activity(deposit, type, title, notes, refund)
  },

  generate_invoice(d, p) {
    const contract = d.need('contracts', p.contract_id, 'Contract not found')
    const month = monthStart(p.month)
    if (d.tables.invoices.some(i => i.contract_id === contract.id && i.billing_month === month && i.status !== 'cancelled' && alive(i))) {
      fail('An invoice for this month already exists')
    }
    if (month < monthStart(contract.start_date) || month > contract.end_date) fail('This month is outside the contract period')
    const payments = d.tables.payments.filter(x => x.contract_id === contract.id && x.payment_month === month && !closed(x) && alive(x))
    const billOf = Object.fromEntries(d.tables.utility_bills.filter(b => b.billing_month === month && alive(b)).map(b => [b.id, b]))
    const shares = d.tables.utility_distributions.filter(s => s.room_id === contract.room_id && billOf[s.utility_bill_id])
    const charge = type => cents(sumBy(shares.filter(s => billOf[s.utility_bill_id].utility_type === type), s => Number(s.amount)))
    const invoice = withTotals({
      id: p.invoice_id, tenant_id: contract.tenant_id, room_id: contract.room_id, contract_id: contract.id, invoice_number: null, billing_month: month,
      monthly_rent: Number(payments.find(x => x.payment_type === 'rent')?.amount || 0), other_charges: charge('custom'),
      ...Object.fromEntries(['electricity', 'water', 'internet', 'gas', 'maintenance'].map(type => [type, charge(type)])),
      discount: 0, late_fees: 0, previous_balance: 0, paid_amount: 0, status: 'sent', notes: null
    })
    if (invoice.total_due <= 0) fail('There is nothing to invoice for this month')
    d.add('invoices', invoice)
    for (const x of payments) {
      if (['rent', 'utility', 'late_fee'].includes(x.payment_type) && !x.invoice_id) d.set('payments', x.id, { invoice_id: invoice.id })
    }
    d.recalculate(invoice.id)
  },

  save_utility_bill(d, { id, bill, shares }) {
    if (!(bill.total_amount > 0)) fail('Enter a valid amount')
    if (cents(sumBy(shares, s => s.amount)) !== cents(bill.total_amount)) fail('The room shares must add up to the total')
    const row = { ...bill, billing_month: monthStart(bill.billing_month) }
    const billId = id || bill.id
    if (id) {
      d.need('utility_bills', id, 'Bill not found')
      d.set('utility_bills', id, { ...row, id })
    } else d.add('utility_bills', { is_paid: false, ...row })
    const paid = new Set(d.tables.utility_distributions.filter(s => s.utility_bill_id === billId && s.is_paid).map(s => s.room_id))
    d.drop('utility_distributions', s => s.utility_bill_id === billId)
    d.tables.utility_distributions = [...d.tables.utility_distributions, ...shares.map(s => ({
      ...s, utility_bill_id: billId, user_id: d.user_id, is_paid: paid.has(s.room_id), paid_amount: paid.has(s.room_id) ? s.amount : 0, created_at: d.at
    }))]
  }
}

// Which tables the server may change for each action, so only those are read back.
const CONTRACT_TABLES = ['contracts', 'rooms', 'payments', 'deposits', 'tenant_activities', 'notifications']
const TOUCHED = {
  create_contract: CONTRACT_TABLES, update_contract_terms: CONTRACT_TABLES, terminate_contract: CONTRACT_TABLES,
  receive_payment: ['payments', 'invoices', 'tenant_activities'],
  settle_deposit: ['deposits', 'tenant_activities'],
  generate_invoice: ['invoices', 'payments'],
  save_utility_bill: ['utility_bills', 'utility_distributions']
}
export function touchedTables({ name, params }) {
  if (TOUCHED[name]) return TOUCHED[name]
  if (params.table === 'payments') return ['payments', 'invoices']
  if (params.table === 'utility_bills') return ['utility_bills', 'utility_distributions']
  return [params.table]
}

// Returns new tables with the change applied, or throws the message of the rule it breaks.
export function applyOperation(tables, operation) {
  const draft = new Draft(tables, operation)
  ACTIONS[operation.name](draft, operation.params)
  return draft.tables
}

// What sync_rental_status() does on the server: past months are late, finished contracts expire.
export function applyCalendar(tables, today, user_id) {
  const draft = new Draft(tables, { id: `expired-${today}`, at: new Date().toISOString(), user_id })
  const month = monthStart(today)
  if (draft.tables.payments.some(p => p.status === 'pending' && p.payment_month < month && alive(p))) {
    draft.tables.payments = draft.tables.payments.map(p =>
      (p.status === 'pending' && p.payment_month < month && alive(p) ? { ...p, status: 'late' } : p))
  }
  for (const c of tables.contracts) {
    if (c.status === 'active' && alive(c) && c.end_date < today) draft.closeContract(c, 'expired', null, today)
  }
  return draft.tables
}

export const contractIds = (start, end, withDeposit) => ({
  contract: newId(), deposit: withDeposit ? newId() : null, payments: Array.from({ length: rentPeriodCount(start, end) }, newId)
})

const inMonth = (row, today) => row.billing_month === monthStart(today)

// Figures per apartment and building, like the views apartment_financials and building_financials.
export function financials({ buildings, apartments, rooms, contracts, payments, utility_bills }, today) {
  const apartmentOf = Object.fromEntries(rooms.map(r => [r.id, r.apartment_id]))
  const ofApartment = Object.fromEntries(apartments.filter(alive).map(a => [a.id, { monthly_rental_income: 0, outstanding_rent: 0, utility_cost: 0 }]))
  const add = (id, key, value) => { if (ofApartment[id]) ofApartment[id][key] = cents(ofApartment[id][key] + Number(value)) }
  for (const c of contracts) if (c.status === 'active' && alive(c)) add(apartmentOf[c.room_id], 'monthly_rental_income', c.monthly_rent)
  for (const p of payments) if (isUnpaid(p) && alive(p) && p.payment_month <= today) add(apartmentOf[p.room_id], 'outstanding_rent', p.amount - p.amount_paid)
  for (const b of utility_bills) if (alive(b) && inMonth(b, today)) add(b.apartment_id, 'utility_cost', b.total_amount)
  for (const f of Object.values(ofApartment)) f.net_income = cents(f.monthly_rental_income - f.utility_cost)

  const ofBuilding = Object.fromEntries(buildings.filter(alive).map(b => {
    const own = apartments.filter(a => alive(a) && a.building_id === b.id).map(a => ofApartment[a.id])
    const total = key => cents(sumBy(own, f => f[key]))
    return [b.id, { monthly_revenue: total('monthly_rental_income'), outstanding_payments: total('outstanding_rent'), net_income: total('net_income') }]
  }))
  return { ofApartment, ofBuilding }
}
