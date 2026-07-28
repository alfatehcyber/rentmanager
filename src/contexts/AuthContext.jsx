import { createContext, useContext, useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

const ROLES = {
  super_admin: { label: 'Super Admin', level: 100, canManageUsers: true, canManageAll: true, canViewAll: true },
  admin: { label: 'Landlord', level: 50, canManageUsers: false, canManageAll: true, canViewAll: false },
  manager: { label: 'Manager', level: 30, canManageUsers: false, canManageAll: true, canViewAll: false },
  staff: { label: 'Staff', level: 20, canManageUsers: false, canManageAll: false, canViewAll: false },
  user: { label: 'User', level: 10, canManageUsers: false, canManageAll: false, canViewAll: false }
}

export function getRoleConfig(role) {
  return ROLES[role] || ROLES.user
}

export function isAdmin(profile) {
  return profile?.role === 'super_admin'
}

export function isLandlord(profile) {
  return ['admin', 'manager'].includes(profile?.role)
}

export function isManagerOrAbove(profile) {
  return getRoleConfig(profile?.role || 'user').level >= 30
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) fetchProfile(session.user.id)
      else setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) {
        await fetchProfile(session.user.id)
      } else {
        setProfile(null)
        setLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function fetchProfile(userId) {
    let profileData = null

    const { data, error } = await supabase.from('users').select('*').eq('id', userId).single()
    if (!error && data) {
      profileData = data
    }

    const { data: { user: authUser } } = await supabase.auth.getUser()

    if (authUser) {
      const isAdminEmail = authUser.email === 'khaled.abdullah@graduate.utm.my'

      if (!profileData) {
        await supabase.from('users').upsert({
          id: authUser.id,
          full_name: authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'User',
          email: authUser.email,
          role: isAdminEmail ? 'super_admin' : 'admin'
        }, { onConflict: 'id' })
        profileData = {
          id: authUser.id,
          email: authUser.email,
          full_name: authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'User',
          role: isAdminEmail ? 'super_admin' : 'admin'
        }
      }

      if (isAdminEmail) {
        profileData.role = 'super_admin'
      }
    }

    setProfile(profileData)
    setLoading(false)
  }

  async function login(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    if (data.user) await fetchProfile(data.user.id)
    return data
  }

  async function signup(email, password, fullName) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: window.location.origin
      }
    })
    if (error) throw error
    return data
  }

  async function logout() {
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
  }

  async function resetPassword(email) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`
    })
    if (error) throw error
  }

  async function updatePassword(newPassword) {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) throw error
  }

  async function refreshProfile() {
    if (!user) return
    await fetchProfile(user.id)
  }

  async function updateProfile(updates) {
    if (!user) return
    const { data, error } = await supabase
      .from('users').update(updates).eq('id', user.id).select().single()
    if (error) throw error
    setProfile(data)
    return data
  }

  async function getAllUsers() {
    if (!isAdmin(profile)) return []
    try {
      const { data, error } = await supabase.rpc('get_all_users_for_admin')
      if (error) throw error
      return data || []
    } catch {
      const { data, error } = await supabase.from('users').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data || []
    }
  }

  async function updateUserRole(userId, newRole) {
    if (!isAdmin(profile)) throw new Error('Only super admins can change roles')
    const { error } = await supabase.from('users').update({ role: newRole }).eq('id', userId)
    if (error) throw error
  }

  async function deleteUser(userId) {
    if (!isAdmin(profile)) throw new Error('Only super admins can delete users')
    if (userId === user?.id) throw new Error('Cannot delete yourself')
    const { error } = await supabase.auth.admin.deleteUser(userId)
    if (error) throw error
    await supabase.from('users').delete().eq('id', userId)
  }

  const value = {
    user, profile, loading,
    login, signup, logout, resetPassword, updatePassword, updateProfile, refreshProfile,
    getAllUsers, updateUserRole, deleteUser,
    isAdmin: isAdmin(profile),
    isSuperAdmin: isAdmin(profile),
    roleConfig: getRoleConfig(profile?.role || 'user')
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
