import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
import { supabase, unwrap } from '../lib/supabase'
import { siteUrl } from '../lib/native'
import { isAdmin } from '../lib/roles'

const AuthContext = createContext(null)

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
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    // Keep this callback synchronous: awaiting a Supabase call inside it can deadlock the client.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const next = session?.user ?? null
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      // Token refreshes keep the same object, so pages do not reload when the tab regains focus.
      setUser(prev => (prev?.id === next?.id ? prev : next))
      if (!next) { setProfile(null); setLoading(false) }
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!user) return
    let active = true
    setLoading(true)
    loadProfile(user)
      .catch(() => null)
      .then(result => { if (active) { setProfile(result); setLoading(false) } })
    return () => { active = false }
  }, [user])

  const refreshProfile = useCallback(async () => {
    if (user) setProfile(await loadProfile(user))
  }, [user])

  const value = useMemo(() => ({
    user, profile, loading, recovering, refreshProfile,
    isSuperAdmin: isAdmin(profile),

    async login(email, password) {
      unwrap(await supabase.auth.signInWithPassword({ email, password }))
    },
    // Returns true when the account can be used at once (email confirmation is off).
    async signup(email, password, fullName) {
      const { session } = unwrap(await supabase.auth.signUp({
        email, password, options: { data: { full_name: fullName }, emailRedirectTo: siteUrl() }
      }))
      return Boolean(session)
    },
    async logout() {
      await supabase.auth.signOut({ scope: 'local' })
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
      setProfile(unwrap(await supabase.from('users').update(updates).eq('id', user.id).select().single()))
    }
  }), [user, profile, loading, recovering, refreshProfile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
