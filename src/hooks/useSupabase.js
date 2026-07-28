import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

export function useSupabase(table, options = {}) {
  const { select = '*', filters = [], orderBy = 'created_at', ascending = false, includeDeleted = false } = options
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  async function getCurrentUserId() {
    const { data: { user } } = await supabase.auth.getUser()
    return user?.id || null
  }

  const fetchData = useCallback(async () => {
    setLoading(true)
    let query = supabase.from(table).select(select)

    if (!includeDeleted) {
      query = query.is('deleted_at', null)
    }

    filters.forEach(f => {
      if (f.value !== undefined && f.value !== null && f.value !== '') {
        if (f.op === 'gte') query = query.gte(f.column, f.value)
        else if (f.op === 'lte') query = query.lte(f.column, f.value)
        else if (f.op === 'like') query = query.ilike(f.column, `%${f.value}%`)
        else if (f.op === 'neq') query = query.neq(f.column, f.value)
        else if (f.op === 'in') query = query.in(f.column, f.value)
        else query = query.eq(f.column, f.value)
      }
    })

    const { data: result, error: err } = await query.order(orderBy, { ascending })
    if (err) setError(err)
    else setData(result || [])
    setLoading(false)
  }, [table, select, JSON.stringify(filters), orderBy, ascending, includeDeleted])

  useEffect(() => { fetchData() }, [fetchData])

  const insert = async (record) => {
    const userId = await getCurrentUserId()
    const recordWithUserId = userId ? { ...record, user_id: userId } : record
    const { data: result, error: err } = await supabase.from(table).insert(recordWithUserId).select().single()
    if (err) throw err
    await fetchData()
    return result
  }

  const update = async (id, record) => {
    const { data: result, error: err } = await supabase.from(table).update(record).eq('id', id).select().single()
    if (err) throw err
    await fetchData()
    return result
  }

  const remove = async (id) => {
    const { error: err } = await supabase.from(table).delete().eq('id', id)
    if (err) throw err
    await fetchData()
  }

  return { data, loading, error, insert, update, remove, refresh: fetchData }
}
