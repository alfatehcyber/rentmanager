import { newId } from './ids'
import { todayISO } from './dates'
import { contractIds } from './ledger'
import { getState, run } from './sync'

// Each of these is one database transaction (see apply_operation() in supabase/offline_sync.sql).
// New records get their ids here, so later changes can refer to them before they are uploaded.

export const createContract = form => run('create_contract', {
  tenant_id: form.tenant_id, room_id: form.room_id, start_date: form.start_date, end_date: form.end_date,
  monthly_rent: form.monthly_rent, deposit_amount: form.deposit_amount || 0, notes: form.notes || null,
  ids: contractIds(form.start_date, form.end_date, form.deposit_amount > 0)
})

export const updateContractTerms = (id, form) => run('update_contract_terms', {
  id, monthly_rent: form.monthly_rent, deposit_amount: form.deposit_amount || 0, notes: form.notes || null,
  deposit_id: newId(), today: todayISO()
})

export const terminateContract = (id, reason) => run('terminate_contract', { id, reason: reason || null, today: todayISO() })

export async function receivePayment(id, amount, date = todayISO()) {
  const before = getState().tables.payments.find(p => p.id === id)
  const tables = await run('receive_payment', { id, amount, date })
  return tables.payments.find(p => p.id === id) ?? before
}

export const settleDeposit = (id, refund, notes) => run('settle_deposit', { id, refund, notes: notes || null, date: todayISO() })

export async function generateInvoice(contractId, month) {
  const id = newId()
  const tables = await run('generate_invoice', { invoice_id: id, contract_id: contractId, month: `${month}-01` })
  const invoice = tables.invoices.find(i => i.id === id)
  if (!invoice) throw new Error('The connection broke. The invoice will appear when it is back.')
  return invoice
}

// `shares` lists the rooms; a room that was already on the bill keeps the id of its share.
export function saveUtilityBill(id, bill, shares) {
  const old = getState().tables.utility_distributions.filter(s => s.utility_bill_id === id)
  return run('save_utility_bill', {
    id, bill: id ? bill : { id: newId(), ...bill },
    shares: shares.map(s => ({ id: old.find(o => o.room_id === s.room_id)?.id ?? newId(), ...s }))
  })
}
