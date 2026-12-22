import { useState, useEffect, useCallback, useRef } from 'react'
import toast from 'react-hot-toast'
import { supabase, fetchAll, unwrap } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { tx } from '../lib/i18n'

// Loads the user's own rows of a table and offers CRUD on it. Row level security lets a super
// admin read everyone's rows; those belong in the admin panel only. Pass includeDeleted to keep
// removed rows, which pages need to show the names behind old contracts and payments.
export function useSupabase(table, { includeDeleted = false, softDelete = true } = {}) {
  const { user } = useAuth()
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    const request = ++latest.current
    try {
      const rows = await fetchAll(() => {
        const query = supabase.from(table).select('*').eq('user_id', user.id)
        return (softDelete && !includeDeleted ? query.is('deleted_at', null) : query)
          .order('created_at', { ascending: false }).order('id')
      })
      if (request !== latest.current) return
      setData(rows)
      setError(null)
    } catch (err) {
      if (request !== latest.current) return
      setError(err)
      toast.error(tx('Could not load data. Check your connection and try again.'), { id: 'load-error' })
    }
    setLoading(false)
  }, [table, includeDeleted, softDelete, user.id])

  useEffect(() => {
    const requests = latest
    refresh()
    return () => { requests.current++ } // drop answers that arrive after leaving the page
  }, [refresh])

  const insert = async (record) => {
    const row = unwrap(await supabase.from(table).insert({ ...record, user_id: user.id }).select().single())
    await refresh()
    return row
  }

  const update = async (id, record) => {
    const row = unwrap(await supabase.from(table).update(record).eq('id', id).select().single())
    await refresh()
    return row
  }

  const remove = async (id) => {
    unwrap(await supabase.from(table).delete().eq('id', id))
    await refresh()
  }

  return { data, loading, error, insert, update, remove, refresh }
}
