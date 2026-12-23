import { getLanguage } from './i18n'

const pad = n => String(n).padStart(2, '0')

// Dates are calendar days in the user's time zone. Never use toISOString() for them:
// it converts to UTC, which is the previous day for much of the morning in Malaysia.
export function toISODate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const todayISO = () => toISODate(new Date())
export const currentMonth = () => todayISO().slice(0, 7)

export function parseDate(value) {
  if (!value) return null
  if (value instanceof Date) return value
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return dateOnly ? new Date(+dateOnly[1], +dateOnly[2] - 1, +dateOnly[3]) : new Date(value)
}

// "2026-12" -> "2027-01"
export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number)
  return toISODate(new Date(y, m - 1 + by, 1)).slice(0, 7)
}

function addMonths(date, count) {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + count + 1, 0).getDate()
  return new Date(date.getFullYear(), date.getMonth() + count, Math.min(date.getDate(), lastDay))
}

// The last day of a rental of so many months: 2027-01-01 and 12 give 2027-12-31.
export function rentalEnd(start, months) {
  const next = addMonths(parseDate(start), months)
  return toISODate(new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1))
}

// Monthly rents in a contract. Mirrors rent_period_count() in the database.
export function rentPeriodCount(start, end) {
  const from = parseDate(start)
  const to = parseDate(end)
  if (!from || !to) return 0
  let count = 0
  while (addMonths(from, count) < to) count++
  return count
}

export function daysUntil(value) {
  const target = parseDate(value)
  const today = parseDate(todayISO())
  return Math.round((target - today) / 86400000)
}

const locale = () => (getLanguage() === 'ar' ? 'ar-u-ca-gregory-nu-latn' : 'en-GB')

function format(value, options) {
  const date = parseDate(value)
  return date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat(locale(), options).format(date) : '-'
}

export const formatDate = v => format(v, { day: 'numeric', month: 'short', year: 'numeric' })
export const formatMonth = v => format(v, { month: 'long', year: 'numeric' })
export const formatMonthShort = v => format(v, { month: 'short' })
export const formatDateTime = v => format(v, { dateStyle: 'medium', timeStyle: 'short' })

export function timeAgo(value) {
  const seconds = Math.round((Date.now() - new Date(value)) / 1000)
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' })
  if (seconds < 60) return rtf.format(0, 'minute')
  if (seconds < 3600) return rtf.format(-Math.floor(seconds / 60), 'minute')
  if (seconds < 86400) return rtf.format(-Math.floor(seconds / 3600), 'hour')
  return rtf.format(-Math.floor(seconds / 86400), 'day')
}
