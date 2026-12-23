import { afterEach, describe, expect, it, vi } from 'vitest'
import { daysUntil, parseDate, rentPeriodCount, rentalEnd, shiftMonth, toISODate, todayISO } from './dates'
import { toCSV } from './export'
import { balanceOf, isDue, receivedOf, totalDue, totalReceived } from './payments'
import { splitAmount } from './utilities'
import { simplePath, sizeFor, suggestedMode } from './workspace'

afterEach(() => vi.useRealTimers())

describe('dates', () => {
  it('uses the local day, not the UTC day', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 1, 0, 30)) // half past midnight, 1 March, local time
    expect(todayISO()).toBe('2026-03-01')
    expect(daysUntil('2026-03-31')).toBe(30)
  })

  it('reads a date as the same calendar day', () => {
    expect(toISODate(parseDate('2026-01-01'))).toBe('2026-01-01')
  })

  it('moves across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -5)).toBe('2025-08')
  })

  it('counts rents like the database does', () => {
    expect(rentPeriodCount('2026-01-01', '2026-12-31')).toBe(12)
    expect(rentPeriodCount('2026-01-15', '2026-07-15')).toBe(6)
    expect(rentPeriodCount('2026-01-31', '2026-03-31')).toBe(2)
    expect(rentPeriodCount('2026-05-01', '2026-04-01')).toBe(0)
    expect(rentPeriodCount('', '2026-04-01')).toBe(0)
  })
})

describe('payments', () => {
  const rows = [
    { amount: 500, amount_paid: 500, status: 'paid', payment_month: '2026-01-01' },
    { amount: 500, amount_paid: 200, status: 'partially_paid', payment_month: '2026-02-01' },
    { amount: 500, amount_paid: 0, status: 'late', payment_month: '2026-03-01' },
    { amount: 500, amount_paid: 0, status: 'pending', payment_month: '2026-05-01' },
    { amount: 500, amount_paid: 0, status: 'cancelled', payment_month: '2026-04-01' }
  ]

  it('counts partial payments as received and only the rest as due', () => {
    expect(receivedOf(rows[1])).toBe(200)
    expect(balanceOf(rows[1])).toBe(300)
    expect(totalReceived(rows)).toBe(700)
  })

  it('does not count future or cancelled months as debt', () => {
    expect(isDue(rows[3], '2026-04')).toBe(false)
    expect(totalDue(rows, '2026-04')).toBe(800)
  })
})

describe('splitAmount', () => {
  it.each([[100, 3], [0.05, 3], [199.99, 7]])('splits %d between %d rooms to the cent', (total, n) => {
    const shares = splitAmount(total, Array(n).fill(1))
    expect(shares.reduce((a, b) => a + Math.round(b * 100), 0)).toBe(Math.round(total * 100))
    expect(Math.max(...shares) - Math.min(...shares)).toBeLessThan(0.011)
  })

  it('follows percentages', () => {
    expect(splitAmount(200, [50, 30, 20])).toEqual([100, 60, 40])
  })
})

describe('CSV export', () => {
  it('escapes quotes and disarms formulas, but keeps numbers', () => {
    expect(toCSV([{ a: 'x "y"', b: '=1+1', c: -5, d: null }])).toBe('"a","b","c","d"\r\n"x ""y""","\'=1+1","-5",""')
  })
})

describe('versions', () => {
  it('suggests by the number of units', () => {
    expect([0, 5, 6, 20, 21].map(sizeFor)).toEqual(['small', 'small', 'medium', 'medium', 'large'])
    expect(['small', 'medium', 'large'].map(suggestedMode)).toEqual(['simple', 'simple', 'advanced'])
  })

  it('sends links to advanced pages to a simple page', () => {
    expect(['/', '/rooms', '/settings', '/admin'].map(p => simplePath(p, 'small'))).toEqual([null, null, null, null])
    expect(['/contracts', '/payments', '/reports'].map(p => simplePath(p, 'small'))).toEqual(['/rooms', '/', '/'])
    expect(simplePath('/reports', 'medium')).toBe(null)
  })
})

describe('rentalEnd', () => {
  it('ends the day before and gives one payment a month', () => {
    expect(rentalEnd('2027-01-01', 12)).toBe('2027-12-31')
    expect(rentalEnd('2027-01-31', 1)).toBe('2027-02-27')
    for (const start of ['2027-01-01', '2027-01-31', '2028-02-29', '2026-12-23']) {
      for (const months of [1, 3, 6, 12, 24]) expect(rentPeriodCount(start, rentalEnd(start, months))).toBe(months)
    }
  })
})
