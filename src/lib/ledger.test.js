import { beforeEach, describe, expect, it } from 'vitest'
import { applyCalendar, applyOperation, contractIds, emptyTables, financials } from './ledger'
import { newId } from './ids'
import { searchAll } from './search'

let tables
let ids
const act = (name, params) => { tables = applyOperation(tables, { id: newId(), at: '2026-12-10T08:00:00Z', user_id: 'u', name, params }) }
const add = (table, row) => act('insert', { table, row })
const refuses = (name, params, message) => {
  const before = tables
  expect(() => act(name, params)).toThrow(message)
  expect(tables).toBe(before)
}
const payment = n => tables.payments.find(p => p.id === ids.payments[n])
const room = () => tables.rooms.find(r => r.id === 'r')

beforeEach(() => {
  tables = emptyTables()
  add('buildings', { id: 'b', name: 'Palm', address: 'x', city: 'JB' })
  add('apartments', { id: 'a', building_id: 'b', apartment_number: '1' })
  add('rooms', { id: 'r', apartment_id: 'a', room_number: 'A', monthly_rent: 500 })
  add('tenants', { id: 't', full_name: 'Salem', phone: '012' })
  ids = contractIds('2026-11-15', '2027-02-14', true)
  act('create_contract', { ids, tenant_id: 't', room_id: 'r', start_date: '2026-11-15', end_date: '2027-02-14', monthly_rent: 500, deposit_amount: 300, notes: null })
})

describe('offline rules', () => {
  it('schedules a contract like the server, across the new year', () => {
    expect(ids.payments.map((_, n) => payment(n).payment_month)).toEqual(['2026-11-01', '2026-12-01', '2027-01-01'])
    expect(room().status).toBe('occupied')
    expect(tables.deposits[0]).toMatchObject({ id: ids.deposit, amount: 300, status: 'held' })
  })

  it('refuses what the server would refuse and leaves nothing behind', () => {
    refuses('create_contract', { ids, tenant_id: 't', room_id: 'r', start_date: '2027-03-01', end_date: '2027-04-01', monthly_rent: 1 }, 'This tenant already has an active contract.')
    refuses('insert', { table: 'tenants', row: { id: 't2', full_name: 'x', phone: '012' } }, 'uq_tenants_owner_phone')
    refuses('insert', { table: 'payments', row: { id: 'p', contract_id: ids.contract, amount: 500, payment_month: '2026-12-01' } }, 'already exists')
    refuses('delete', { table: 'buildings', id: 'b' }, 'still contains apartments')
    refuses('delete', { table: 'rooms', id: 'r' }, 'active contract')
  })

  it('adds partial payments up to the balance', () => {
    act('receive_payment', { id: ids.payments[0], amount: 200.1, date: '2026-12-10' })
    expect(payment(0)).toMatchObject({ status: 'partially_paid', amount_paid: 200.1 })
    refuses('receive_payment', { id: ids.payments[0], amount: 300, date: '2026-12-10' }, 'exceeds')
    act('receive_payment', { id: ids.payments[0], amount: 299.9, date: '2026-12-11' })
    expect(payment(0)).toMatchObject({ status: 'paid', amount_paid: 500, payment_date: '2026-12-11' })
    refuses('receive_payment', { id: ids.payments[0], amount: 1, date: '2026-12-10' }, 'already settled')
  })

  it('invoices rent and utilities and follows the payments', () => {
    act('save_utility_bill', { id: null, bill: { id: 'w', apartment_id: 'a', utility_type: 'water', billing_month: '2026-12-01', total_amount: 40 }, shares: [{ id: 's', room_id: 'r', amount: 40 }] })
    act('generate_invoice', { invoice_id: 'i', contract_id: ids.contract, month: '2026-12-01' })
    expect(tables.invoices[0]).toMatchObject({ total_due: 540, remaining_balance: 540, water: 40, status: 'sent' })
    act('receive_payment', { id: ids.payments[1], amount: 500, date: '2026-12-10' })
    expect(tables.invoices[0]).toMatchObject({ remaining_balance: 40, status: 'partial' })
    act('update', { table: 'payments', id: ids.payments[1], row: { status: 'pending' } })
    expect(tables.invoices[0]).toMatchObject({ remaining_balance: 540, status: 'sent' })
  })

  it('keeps who has paid when a bill is edited', () => {
    const bill = { apartment_id: 'a', utility_type: 'gas', billing_month: '2026-12-01', total_amount: 40 }
    act('save_utility_bill', { id: null, bill: { id: 'w', ...bill }, shares: [{ id: 's', room_id: 'r', amount: 40 }] })
    act('update', { table: 'utility_distributions', id: 's', row: { is_paid: true, paid_amount: 40 } })
    act('save_utility_bill', { id: 'w', bill: { ...bill, total_amount: 30 }, shares: [{ id: 's', room_id: 'r', amount: 30 }] })
    expect(tables.utility_distributions).toMatchObject([{ id: 's', is_paid: true, paid_amount: 30 }])
    expect(tables.utility_bills[0]).toMatchObject({ id: 'w', total_amount: 30 })
  })

  it('ends a contract: future rent is cancelled, debt stays, the room is free', () => {
    act('terminate_contract', { id: ids.contract, reason: 'moved', today: '2026-12-10' })
    expect(ids.payments.map((_, n) => payment(n).status)).toEqual(['pending', 'pending', 'cancelled'])
    expect(room().status).toBe('available')
    act('settle_deposit', { id: ids.deposit, refund: 100, notes: 'x', date: '2026-12-10' })
    expect(tables.deposits[0].status).toBe('partially_refunded')
  })

  it('moves on with the calendar', () => {
    const later = applyCalendar(tables, '2027-02-20', 'u')
    expect(later.payments.map(p => p.status)).toEqual(['late', 'late', 'late'])
    expect(later.contracts[0].status).toBe('expired')
    expect(applyCalendar(tables, '2026-11-20', 'u')).toEqual(tables)
  })

  it('computes the figures of the financial views', () => {
    const { ofApartment, ofBuilding } = financials(tables, '2026-12-10')
    expect(ofApartment.a).toEqual({ monthly_rental_income: 500, outstanding_rent: 1000, utility_cost: 0, net_income: 500 })
    expect(ofBuilding.b).toEqual({ monthly_revenue: 500, outstanding_payments: 1000, net_income: 500 })
  })
})

describe('search', () => {
  it('finds records on the device, also through the tenant', () => {
    const found = searchAll(tables, 'sal')
    expect(found.tenants.map(t => t.id)).toEqual(['t'])
    expect(found.contracts[0].room.room_number).toBe('A')
    expect(found.payments).toHaveLength(3)
    expect(searchAll(tables, '%').tenants).toEqual([])
  })
})
