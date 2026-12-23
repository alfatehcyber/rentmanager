import { useState } from 'react'
import toast from 'react-hot-toast'
import { Globe, Info, LayoutDashboard, Moon, Palette, Shield, Sun, User } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import LogoutButton from '../components/LogoutButton'
import WorkspaceForm from '../components/WorkspaceForm'
import { useWorkspace } from '../contexts/WorkspaceContext'
import PasswordInput from '../components/PasswordInput'
import { Button, DetailList, Field, Input, Notice, Select, Tabs, useSubmit } from '../components/ui'
import { tx } from '../lib/i18n'
import { ACCOUNT_TYPES, accountLabel } from '../lib/roles'
import { isDark, setDark } from '../lib/theme'

function ProfileForm() {
  const { profile, updateProfile } = useAuth()
  const { t } = useLanguage()
  const [name, setName] = useState(profile?.full_name || '')
  const [business, setBusiness] = useState(profile?.business_name || '')
  const [accountType, setAccountType] = useState(profile?.account_type || '')
  const [phone, setPhone] = useState(profile?.phone || '')
  const { busy, error, submit } = useSubmit(async () => {
    await updateProfile({ full_name: name.trim(), phone: phone.trim() || null, business_name: business.trim() || null, account_type: accountType || null })
    toast.success(t('settings.saved'))
  })
  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Notice>{error}</Notice>}
      <Field label={t('auth.fullName')} required><Input value={name} onChange={e => setName(e.target.value)} required pattern=".*\S.*" autoComplete="name" /></Field>
      <Field label={t('auth.email')} hint={t('settings.emailCannotChange')}><Input type="email" value={profile?.email || ''} disabled /></Field>
      <Field label={t('tenants.phone')} hint={tx('Shown on receipts and invoices')}><Input type="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" /></Field>
      <Field label={tx('Business name')} hint={tx('Printed on receipts and invoices instead of your name')}><Input value={business} onChange={e => setBusiness(e.target.value)} autoComplete="organization" /></Field>
      {profile?.role === 'super_admin' ? <p className="text-sm text-gray-500">{tx('Role')}: {accountLabel(profile)}</p> : (
        <Field label={tx('You are')}>
          <Select value={accountType} onChange={e => setAccountType(e.target.value)}>
            <option value="">{tx('Select')}</option>
            {Object.entries(ACCOUNT_TYPES).map(([value, label]) => <option key={value} value={value}>{tx(label)}</option>)}
          </Select>
        </Field>
      )}
      <Button type="submit" disabled={busy}>{busy ? tx('Saving...') : t('settings.saveChanges')}</Button>
    </form>
  )
}

function PasswordForm() {
  const { changePassword } = useAuth()
  const { t } = useLanguage()
  const empty = { current: '', next: '', confirm: '' }
  const [form, setForm] = useState(empty)
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }), required: true })
  const { busy, error, submit } = useSubmit(async () => {
    if (form.next !== form.confirm) throw new Error('The passwords do not match.')
    await changePassword(form.current, form.next)
    setForm(empty)
    toast.success(tx('Password updated'))
  })
  return (
    <form onSubmit={submit} className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-800">{t('settings.changePassword')}</h2>
      {error && <Notice>{error}</Notice>}
      <Field label={t('settings.currentPassword')}><PasswordInput {...bind('current')} autoComplete="current-password" /></Field>
      <Field label={t('settings.newPassword')} hint={tx('At least 8 characters')}><PasswordInput {...bind('next')} minLength={8} autoComplete="new-password" /></Field>
      <Field label={t('settings.confirmNewPassword')}><PasswordInput {...bind('confirm')} minLength={8} autoComplete="new-password" /></Field>
      <Button type="submit" disabled={busy}>{busy ? tx('Saving...') : t('settings.updatePassword')}</Button>
    </form>
  )
}

function Appearance() {
  const { t, lang, toggleLang } = useLanguage()
  const [dark, setDarkState] = useState(isDark)
  const Icon = dark ? Moon : Sun
  function toggle() {
    setDark(!dark)
    setDarkState(!dark)
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Icon className="h-5 w-5 text-gray-600" />
          <div>
            <p id="dark-mode" className="text-sm font-medium text-gray-800">{t('settings.darkMode')}</p>
            <p className="text-xs text-gray-500">{t('settings.darkModeDesc')}</p>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={dark} aria-labelledby="dark-mode" onClick={toggle} dir="ltr"
          className={`h-6 w-11 rounded-full p-0.5 transition-colors ${dark ? 'bg-blue-600' : 'bg-gray-400'}`}>
          <span className={`block h-5 w-5 rounded-full bg-slate-50 transition-transform ${dark ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      <div className="flex items-center justify-between gap-4 border-t border-gray-100 pt-4">
        <div className="flex items-center gap-3"><Globe className="h-5 w-5 text-gray-600" /><p className="text-sm font-medium text-gray-800">{tx('Language')}</p></div>
        <Button variant="secondary" onClick={toggleLang}>{lang === 'en' ? 'العربية' : 'English'}</Button>
      </div>
    </div>
  )
}

export default function Settings() {
  const { t } = useLanguage()
  const [tab, setTab] = useState('profile')
  const { simple } = useWorkspace()
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{t('settings.title')}</h1>
        <p className="text-gray-500 text-xs sm:text-sm">{t('settings.subtitle')}</p>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        ['profile', t('settings.profile'), User], ['workspace', tx('Simple or advanced'), LayoutDashboard], ['security', t('settings.security'), Shield],
        ['appearance', t('settings.appearance'), Palette], ['about', t('settings.about'), Info]
      ]} />
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 sm:p-6 max-w-2xl">
        {tab === 'profile' && <ProfileForm />}
        {tab === 'workspace' && <WorkspaceForm submitLabel={t('settings.saveChanges')} onDone={() => toast.success(t('settings.saved'))} />}
        {tab === 'security' && <PasswordForm />}
        {tab === 'appearance' && <Appearance />}
        {tab === 'about' && <DetailList items={[[tx('Application'), t('app.name')], [t('settings.version'), __APP_VERSION__]]} />}
      </div>
      {simple && <LogoutButton className="px-4 py-3 border border-gray-200 bg-white text-red-600 hover:bg-red-50" />}
    </div>
  )
}
