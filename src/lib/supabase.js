import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isConfigured = Boolean(supabaseUrl && supabaseAnonKey)

// The library's own default name, spelled out because offline sign-in looks for it.
const storageKey = isConfigured ? `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token` : ''
export const supabase = isConfigured ? createClient(supabaseUrl, supabaseAnonKey, { auth: { storageKey } }) : null

// True while the device still holds a sign-in, even one that cannot be renewed without internet.
export const hasStoredSession = () => localStorage.getItem(storageKey) !== null
export const removeStoredSession = () => localStorage.removeItem(storageKey)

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
