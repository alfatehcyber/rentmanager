import { useMemo } from 'react'
import { todayISO } from '../lib/dates'
import { financials } from '../lib/ledger'
import { useSync } from './useSync'

// Figures of every apartment and building, by id.
export function useFinancials() {
  const { tables } = useSync()
  return useMemo(() => financials(tables, todayISO()), [tables])
}
