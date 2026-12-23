import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
import { hasStoredSession, removeStoredSession, supabase, unwrap } from '../lib/supabase'
import { siteUrl } from '../lib/native'
import { forget, start, stop } from '../lib/sync'
import { isAdmin } from '../lib/roles'

const AuthContext = createContext(null)

// The last signed-in account, so the app opens without internet. It gives no access to the server:
// that needs the session, which Supabase keeps and renews separately.
const REMEMBERED = 'rentmanager-account'
const remember = account => localStorage.setItem(REMEMBERED, JSON.stringify(account))
function remembered() {
  if (!hasStoredSession()) return null
  try {
    return JSON.parse(localStorage.getItem(REMEMBERED))
  } catch {
    return null
  }
}

async function loadProfile(authUser) {
  const existing = unwrap(await supabase.from('users').select('*').eq('id', authUser.id).maybeSingle())
  if (existing) return existing
  // Accounts created before the signup trigger existed have no profile row.
  return unwrap(await supabase.from('users').insert({
    id: authUser.id,
    email: authUser.email,
    full_name: authUser.user_metadata?.full_name || authUser.email.split('@')[0],
    role: 'admin'
  }).select().single())
}

export function AuthProvider({ children }) {
  const [initial] = useState(remembered)
  const [user, setUser] = useState(initial?.user ?? null)
  const [profile, setProfile] = useState(initial?.profile ?? null)
  const [loading, setLoading] = useState(!initial)
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    // Keep this callback synchronous: awaiting a Supabase call inside it can deadlock the client.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const next = session?.user ?? null
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      // Without internet an old session cannot be renewed, but it is still there: stay signed in.
      if (!next && event === 'INITIAL_SESSION' && remembered()) return
      // Token refreshes keep the same object, so pages do not reload when the tab regains focus.
      setUser(prev => (prev?.id === next?.id ? prev : next))
      if (!next) { setProfile(null); setLoading(false); localStorage.removeItem(REMEMBERED) }
    })
    return () => subscription.unsubscribe()
  }, [])

  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    start(userId)
    return stop
  }, [userId])

  const refreshProfile = useCallback(async () => {
    const latest = await loadProfile(user)
    remember({ user: { id: user.id, email: user.email, user_metadata: user.user_metadata }, profile: latest })
    setProfile(latest)
  }, [user])

  useEffect(() => {
    if (!user) return
    const known = remembered()?.user.id === user.id
    if (!known) { setProfile(null); setLoading(true) }
    let active = true
    const load = () => refreshProfile().catch(() => {}).then(() => { if (active) setLoading(false) })
    load()
    window.addEventListener('online', load)
    return () => { active = false; window.removeEventListener('online', load) }
  }, [user, refreshProfile])

  const value = useMemo(() => ({
    user, profile, loading, recovering, refreshProfile,
    isSuperAdmin: isAdmin(profile),

    async login(email, password) {
      unwrap(await supabase.auth.signInWithPassword({ email, password }))
    },
    // Returns true when the account can be used at once (email confirmation is off).
    async signup(email, password, details) {
      const { session } = unwrap(await supabase.auth.signUp({
        email, password, options: { data: details, emailRedirectTo: siteUrl() }
      }))
      return Boolean(session)
    },
    async logout() {
      await forget(user.id)
      localStorage.removeItem(REMEMBERED)
      // Offline the server cannot be told, and the call may wait long for it.
      if (navigator.onLine) await Promise.race([supabase.auth.signOut({ scope: 'local' }), new Promise(done => { setTimeout(done, 5000) })])
      removeStoredSession()
      setUser(null)
      setProfile(null)
    },
    async resetPassword(email) {
      unwrap(await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}/reset-password` }))
    },
    async setNewPassword(password) {
      unwrap(await supabase.auth.updateUser({ password }))
      setRecovering(false)
    },
    async changePassword(current, next) {
      const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: current })
      if (error) throw new Error('Current password is incorrect')
      unwrap(await supabase.auth.updateUser({ password: next }))
    },
    async updateProfile(updates) {
      unwrap(await supabase.from('users').update(updates).eq('id', user.id).select().single())
      await refreshProfile()
    }
  }), [user, profile, loading, recovering, refreshProfile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
