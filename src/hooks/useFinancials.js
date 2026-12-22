import { useEffect, useState } from 'react'
import { supabase, fetchAll } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

// Figures per building or apartment, keyed by `idColumn`. Reloads whenever `source` changes,
// so totals stay right after an edit.
export function useFinancials(view, idColumn, source) {
  const { user } = useAuth()
  const [figures, setFigures] = useState({})

  useEffect(() => {
    let active = true
    fetchAll(() => supabase.from(view).select('*').eq('user_id', user.id).order(idColumn)).then(
      rows => { if (active) setFigures(Object.fromEntries(rows.map(r => [r[idColumn], r]))) },
      () => {} // the main table already reports connection errors
    )
    return () => { active = false }
  }, [view, idColumn, source, user.id])

  return figures
}
