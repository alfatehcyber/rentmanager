import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import AuthCard from '../components/AuthCard'
import PasswordInput from '../components/PasswordInput'
import Spinner from '../components/Spinner'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'

export default function ResetPassword() {
  const { user, loading, setNewPassword } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (password !== confirm) { setError(tx('The passwords do not match.')); return }
    setBusy(true)
    try {
      await setNewPassword(password)
      toast.success(tx('Password updated'))
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <AuthCard title={tx('Set a new password')}>
      {loading ? <Spinner /> : !user ? (
        <div className="space-y-4 text-sm text-gray-600">
          <p>{tx('This link is invalid or has expired. Request a new one from the sign in page.')}</p>
          <Link to="/login" className="text-blue-600 hover:underline">{tx('Back to sign in')}</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">{error}</div>}
          <div>
            <label htmlFor="new-password" className="block text-sm font-medium text-gray-700 mb-1">{t('settings.newPassword')}</label>
            <PasswordInput id="new-password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
          </div>
          <div>
            <label htmlFor="confirm-password" className="block text-sm font-medium text-gray-700 mb-1">{t('settings.confirmNewPassword')}</label>
            <PasswordInput id="confirm-password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required minLength={8} />
          </div>
          <button type="submit" disabled={busy} className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50">
            {busy ? t('auth.pleaseWait') : t('settings.updatePassword')}
          </button>
        </form>
      )}
    </AuthCard>
  )
}
