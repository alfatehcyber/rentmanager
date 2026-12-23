import { useMemo } from 'react'
import { newId } from '../lib/ids'
import { getState, run } from '../lib/sync'
import { useSync } from './useSync'

const newestFirst = (a, b) => (b.created_at || '').localeCompare(a.created_at || '') || a.id.localeCompare(b.id)

// Money recorded on two devices must not overwrite each other: the server compares these first.
const expectation = (table, row, changes) =>
  (table === 'payments' && ['status', 'amount', 'payment_date'].some(key => key in changes)
    ? { amount: row.amount, amount_paid: row.amount_paid } : {})

// The account's own rows of a table, from the copy on the device, with CRUD on it. Pass
// includeDeleted to keep removed rows, which pages need to show the names behind old contracts
// and payments.
export function useSupabase(table, { includeDeleted = false } = {}) {
  const { tables, ready } = useSync()
  const rows = tables[table]
  const data = useMemo(() => rows.filter(r => includeDeleted || !r.deleted_at).sort(newestFirst), [rows, includeDeleted])

  const insert = async (record) => {
    const row = { id: newId(), ...record }
    const next = await run('insert', { table, row })
    return next[table].find(r => r.id === row.id) ?? row
  }

  // Sends only what changed, so edits of other fields on another device survive.
  const update = async (id, record) => {
    const before = getState().tables[table].find(r => r.id === id) ?? {}
    const changes = Object.fromEntries(Object.entries(record).filter(([key, value]) => value !== before[key]))
    if (!Object.keys(changes).length) return before
    const next = await run('update', { table, id, row: changes, expect: expectation(table, before, changes) })
    return next[table].find(r => r.id === id) ?? before
  }

  const remove = id => run('delete', { table, id })

  return { data, loading: !ready, insert, update, remove }
}
