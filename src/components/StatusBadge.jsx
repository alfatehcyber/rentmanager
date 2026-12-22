import { tx } from '../lib/i18n'

const green = 'bg-green-100 text-green-700'
const yellow = 'bg-yellow-100 text-yellow-700'
const red = 'bg-red-100 text-red-700'
const blue = 'bg-blue-100 text-blue-700'
const gray = 'bg-gray-100 text-gray-600'
const purple = 'bg-purple-100 text-purple-700'

const STATUSES = {
  // payments
  paid: ['Paid', green], pending: ['Pending', yellow], late: ['Overdue', red],
  partially_paid: ['Partially paid', blue], cancelled: ['Cancelled', gray], refunded: ['Refunded', purple],
  // contracts
  active: ['Active', green], expired: ['Expired', gray], terminated: ['Terminated', red],
  // rooms
  available: ['Available', green], occupied: ['Occupied', red], reserved: ['Reserved', yellow], maintenance: ['Maintenance', gray],
  // deposits
  held: ['Held', green], partially_refunded: ['Partially refunded', blue], forfeited: ['Forfeited', red],
  // invoices and bills
  draft: ['Draft', gray], sent: ['Issued', yellow], partial: ['Partially paid', blue], overdue: ['Overdue', red], unpaid: ['Unpaid', red]
}

// eslint-disable-next-line react/only-export-components
export const statusLabel = status => tx(STATUSES[status]?.[0] || status || '-')

export default function StatusBadge({ status }) {
  return (
    <span className={`inline-block whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium ${STATUSES[status]?.[1] || gray}`}>
      {statusLabel(status)}
    </span>
  )
}
