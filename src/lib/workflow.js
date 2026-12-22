import { rpc } from './supabase'
import { todayISO } from './dates'

// Each of these is one database transaction (see supabase/v2_upgrade.sql).

export const createContract = form => rpc('create_contract', {
  p_tenant_id: form.tenant_id, p_room_id: form.room_id,
  p_start_date: form.start_date, p_end_date: form.end_date,
  p_monthly_rent: form.monthly_rent, p_deposit_amount: form.deposit_amount || 0, p_notes: form.notes || null
})

export const updateContractTerms = (id, form) => rpc('update_contract_terms', {
  p_contract_id: id, p_monthly_rent: form.monthly_rent,
  p_deposit_amount: form.deposit_amount || 0, p_notes: form.notes || null, p_today: todayISO()
})

export const terminateContract = (id, reason) => rpc('terminate_contract', {
  p_contract_id: id, p_reason: reason || null, p_today: todayISO()
})

export const receivePayment = (id, amount, date = todayISO()) => rpc('receive_payment', {
  p_payment_id: id, p_amount: amount, p_date: date
})

export const settleDeposit = (id, refund, notes) => rpc('settle_deposit', {
  p_deposit_id: id, p_refund: refund, p_notes: notes || null, p_date: todayISO()
})

export const generateInvoice = (contractId, month) => rpc('generate_monthly_invoice', {
  p_contract_id: contractId, p_billing_month: `${month}-01`
})

export const saveUtilityBill = (id, bill, shares) => rpc('save_utility_bill', { p_id: id, p_bill: bill, p_shares: shares })

export const syncRentalStatus = () => rpc('sync_rental_status', { p_today: todayISO() })
