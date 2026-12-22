import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = isConfigured ? createClient(supabaseUrl, supabaseAnonKey) : null

const PAGE_SIZE = 1000

// The API returns at most 1000 rows per request, which silently truncated totals.
// `build` must return a fresh query each time, with a stable order.
export async function fetchAll(build) {
  const rows = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build().range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE_SIZE) return rows
  }
}

export async function rpc(name, params) {
  const { data, error } = await supabase.rpc(name, params)
  if (error) throw error
  return data
}

// Throws on error, so a failed query is reported instead of shown as an empty list.
export function unwrap({ data, error }) {
  if (error) throw error
  return data
}
