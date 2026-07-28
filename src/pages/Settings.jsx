import { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { supabase } from '../lib/supabase'
import toast from 'react-hot-toast'
import { User, Shield, Palette, Info, Save, Eye, EyeOff, Sun, Moon, Database, Server, Clock, RefreshCw } from 'lucide-react'

export default function Settings() {
  const { profile, user, refreshProfile } = useAuth()
  const { t } = useLanguage()
  const [activeTab, setActiveTab] = useState('profile')
  const [saving, setSaving] = useState(false)

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPw, setShowCurrentPw] = useState(false)
  const [showNewPw, setShowNewPw] = useState(false)

  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('theme') === 'dark')

  const [dbStats, setDbStats] = useState({ buildings: 0, rooms: 0, tenants: 0, contracts: 0 })
  const [statsLoading, setStatsLoading] = useState(true)

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '')
      setPhone(profile.phone || '')
    }
  }, [profile])

  useEffect(() => {
    if (activeTab === 'about') fetchDbStats()
  }, [activeTab])

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
    localStorage.setItem('theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  async function fetchDbStats() {
    setStatsLoading(true)
    const [b, r, t2, c] = await Promise.all([
      supabase.from('buildings').select('*', { count: 'exact', head: true }),
      supabase.from('rooms').select('*', { count: 'exact', head: true }),
      supabase.from('tenants').select('*', { count: 'exact', head: true }),
      supabase.from('contracts').select('*', { count: 'exact', head: true }),
    ])
    setDbStats({
      buildings: b.count || 0,
      rooms: r.count || 0,
      tenants: t2.count || 0,
      contracts: c.count || 0,
    })
    setStatsLoading(false)
  }

  async function handleSaveProfile() {
    if (!fullName.trim()) {
      toast.error('Full name is required')
      return
    }
    setSaving(true)
    const { error } = await supabase
      .from('users')
      .update({ full_name: fullName.trim(), phone: phone.trim() })
      .eq('id', user.id)
    setSaving(false)
    if (error) {
      toast.error(error.message)
    } else {
      toast.success('Profile updated successfully')
    }
  }

  async function handleChangePassword() {
    if (!currentPassword || !newPassword) {
      toast.error('Please fill in all password fields')
      return
    }
    if (newPassword.length < 6) {
      toast.error('New password must be at least 6 characters')
      return
    }
    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match')
      return
    }
    setSaving(true)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    setSaving(false)
    if (error) {
      toast.error(error.message)
    } else {
      toast.success('Password updated successfully')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    }
  }

  const tabs = [
    { id: 'profile', label: t('settings.profile'), icon: User },
    { id: 'security', label: t('settings.security'), icon: Shield },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'about', label: 'About', icon: Info },
  ]

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">{t('settings.title')}</h1>
        <p className="text-gray-500 text-sm">{t('settings.subtitle')}</p>
      </div>

      <div className="flex gap-1 sm:gap-2 border-b">
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            <tab.icon className="h-4 w-4" /> {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">

        {activeTab === 'profile' && (
          <div className="space-y-4 max-w-xl">
            <div className="flex items-center gap-4 mb-6">
              <div className="h-16 w-16 bg-blue-600 rounded-full flex items-center justify-center text-white text-2xl font-bold">
                {profile?.full_name?.charAt(0) || 'A'}
              </div>
              <div>
                <h2 className="text-lg font-semibold">{profile?.full_name || 'Admin'}</h2>
                <p className="text-sm text-gray-500">{profile?.email}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="inline-block px-2 py-0.5 bg-blue-100 text-blue-700 text-xs font-medium rounded-full capitalize">{profile?.role || 'user'}</span>
                  <button onClick={async () => { await refreshProfile(); toast.success('Profile refreshed') }}
                    className="p-1 hover:bg-gray-100 rounded text-gray-400 hover:text-gray-600" title="Refresh profile">
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('auth.fullName')}</label>
                <input type="text" value={fullName} onChange={e => setFullName(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('auth.email')}</label>
                <input type="email" value={profile?.email || ''} disabled
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg bg-gray-50 text-gray-500 cursor-not-allowed" />
                <p className="text-xs text-gray-400 mt-1">{t('settings.emailCannotChange')}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('tenants.phone')}</label>
                <input type="text" value={phone} onChange={e => setPhone(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
            </div>
            <button onClick={handleSaveProfile} disabled={saving}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm font-medium transition-colors">
              <Save className="h-4 w-4" /> {saving ? 'Saving...' : t('settings.saveChanges')}
            </button>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="space-y-4 max-w-xl">
            <h2 className="text-lg font-semibold">{t('settings.changePassword')}</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.currentPassword')}</label>
                <div className="relative">
                  <input type={showCurrentPw ? 'text' : 'password'} value={currentPassword} onChange={e => setCurrentPassword(e.target.value)}
                    className="w-full px-4 py-2.5 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                  <button type="button" onClick={() => setShowCurrentPw(!showCurrentPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.newPassword')}</label>
                <div className="relative">
                  <input type={showNewPw ? 'text' : 'password'} value={newPassword} onChange={e => setNewPassword(e.target.value)}
                    className="w-full px-4 py-2.5 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                  <button type="button" onClick={() => setShowNewPw(!showNewPw)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.confirmNewPassword')}</label>
                <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
            </div>
            <button onClick={handleChangePassword} disabled={saving}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm font-medium transition-colors">
              <Shield className="h-4 w-4" /> {saving ? 'Updating...' : t('settings.updatePassword')}
            </button>
          </div>
        )}

        {activeTab === 'appearance' && (
          <div className="space-y-6 max-w-xl">
            <h2 className="text-lg font-semibold">Appearance</h2>
            <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
              <div className="flex items-center gap-3">
                {darkMode ? <Moon className="h-5 w-5 text-indigo-500" /> : <Sun className="h-5 w-5 text-amber-500" />}
                <div>
                  <p className="text-sm font-medium text-gray-800">Dark Mode</p>
                  <p className="text-xs text-gray-500">{darkMode ? 'Currently using dark theme' : 'Currently using light theme'}</p>
                </div>
              </div>
              <button onClick={() => setDarkMode(!darkMode)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${darkMode ? 'bg-blue-600' : 'bg-gray-300'}`}>
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${darkMode ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>
            <p className="text-xs text-gray-400">Your preference is saved in this browser and will persist across sessions.</p>
          </div>
        )}

        {activeTab === 'about' && (
          <div className="space-y-6 max-w-xl">
            <h2 className="text-lg font-semibold">About RentManager</h2>
            <div className="bg-gray-50 rounded-lg border border-gray-100 divide-y divide-gray-100">
              <div className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <Info className="h-5 w-5 text-blue-500" />
                  <span className="text-sm font-medium text-gray-700">Version</span>
                </div>
                <span className="text-sm text-gray-500">1.0.0</span>
              </div>
              <div className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <Clock className="h-5 w-5 text-blue-500" />
                  <span className="text-sm font-medium text-gray-700">Last Updated</span>
                </div>
                <span className="text-sm text-gray-500">July 2026</span>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Database className="h-4 w-4 text-blue-500" /> Database Statistics
              </h3>
              {statsLoading ? (
                <p className="text-sm text-gray-400">Loading stats...</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Buildings', value: dbStats.buildings },
                    { label: 'Rooms', value: dbStats.rooms },
                    { label: 'Tenants', value: dbStats.tenants },
                    { label: 'Contracts', value: dbStats.contracts },
                  ].map(stat => (
                    <div key={stat.label} className="bg-blue-50 rounded-lg p-4 text-center border border-blue-100">
                      <p className="text-2xl font-bold text-blue-600">{stat.value}</p>
                      <p className="text-xs text-gray-500 mt-1">{stat.label}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-gray-50 rounded-lg border border-gray-100 p-4">
              <div className="flex items-center gap-3">
                <Server className="h-5 w-5 text-gray-400" />
                <div>
                  <p className="text-sm font-medium text-gray-700">Powered by Supabase</p>
                  <p className="text-xs text-gray-400">Authentication, database, and real-time subscriptions</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
