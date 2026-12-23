import { tx } from './i18n'

// English labels for values stored in the database. Show them through tx().
export const PAYMENT_TYPES = {
  rent: 'Rent', deposit: 'Deposit', utility: 'Utility', late_fee: 'Late fee', other: 'Other'
}
export const ROOM_TYPES = { master: 'Master room', medium: 'Medium room', small: 'Small room' }
export const UTILITY_TYPES = {
  electricity: 'Electricity', water: 'Water', internet: 'Internet', gas: 'Gas', maintenance: 'Maintenance', custom: 'Custom'
}
export const DISTRIBUTION_METHODS = { equal: 'Equal split', manual: 'Manual amounts', percentage: 'Percentage' }

export const utilityName = (bill, tx) => (bill.utility_type === 'custom' && bill.custom_name) || tx(UTILITY_TYPES[bill.utility_type])

// The server numbers invoices, so one made offline gets its number after the upload.
export const invoiceNumber = invoice => invoice.invoice_number || tx('No number yet')

export const byId = rows => Object.fromEntries(rows.map(r => [r.id, r]))
