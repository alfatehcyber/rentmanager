import { currentMonth } from './dates'

export const UNPAID_STATUSES = ['pending', 'late', 'partially_paid']

export const isUnpaid = p => UNPAID_STATUSES.includes(p.status)

export function balanceOf(payment) {
  return isUnpaid(payment) ? Number(payment.amount) - Number(payment.amount_paid || 0) : 0
}

export function receivedOf(payment) {
  return ['paid', 'partially_paid'].includes(payment.status) ? Number(payment.amount_paid || 0) : 0
}

// Future months are scheduled, not owed yet.
export const isDue = (p, month = currentMonth()) => isUnpaid(p) && p.payment_month.slice(0, 7) <= month

export const sumBy = (rows, value) => rows.reduce((sum, row) => sum + value(row), 0)

export const totalReceived = payments => sumBy(payments, receivedOf)
export const totalDue = (payments, month) => sumBy(payments.filter(p => isDue(p, month)), balanceOf)
