import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import AuthCard from '../components/AuthCard'
import PasswordInput from '../components/PasswordInput'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'
import { ACCOUNT_TYPES } from '../lib/roles'

const inputClass = 'w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none'

export default function Login() {
  const { user, recovering, login, signup, resetPassword } = useAuth()
  const { t, isRTL } = useLanguage()
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [accountType, setAccountType] = useState('')
  const [business, setBusiness] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={recovering ? '/reset-password' : '/'} replace />

  function switchTo(next) {
    setMode(next)
    setError('')
    setPassword('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'login') {
        await login(email.trim(), password)
      } else if (mode === 'signup') {
        const signedIn = await signup(email.trim(), password, {
          full_name: fullName.trim(), account_type: accountType, business_name: business.trim()
        })
        if (!signedIn) {
          toast.success(tx('Account created. Open the link we sent to your email to activate it.'), { duration: 8000 })
          switchTo('login')
        }
      } else {
        await resetPassword(email.trim())
        toast.success(tx('If this email has an account, a reset link is on its way.'), { duration: 8000 })
        switchTo('login')
      }
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  const labels = {
    login: [t('auth.loginTitle'), t('auth.login')],
    signup: [t('auth.signupTitle'), t('auth.signup')],
    reset: [tx('Reset password'), tx('Send reset link')]
  }[mode]

  return (
    <AuthCard title={labels[0]}>
      {mode === 'reset' && <p className="text-sm text-gray-600 mb-4">{tx('Enter your email and we will send you a link to set a new password.')}</p>}
      {error && <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'signup' && (
          <>
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1">{t('auth.fullName')}</label>
              <input id="name" type="text" autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label htmlFor="account-type" className="block text-sm font-medium text-gray-700 mb-1">{tx('You are')}</label>
              <select id="account-type" value={accountType} onChange={e => setAccountType(e.target.value)} className={inputClass} required>
                <option value="">{tx('Select')}</option>
                {Object.entries(ACCOUNT_TYPES).map(([value, label]) => <option key={value} value={value}>{tx(label)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="business" className="block text-sm font-medium text-gray-700 mb-1">{tx('Business name (optional)')}</label>
              <input id="business" type="text" autoComplete="organization" value={business} onChange={e => setBusiness(e.target.value)} className={inputClass} />
            </div>
          </>
        )}
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">{t('auth.email')}</label>
          <input id="email" type="email" dir="ltr" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={inputClass} required />
        </div>
        {mode !== 'reset' && (
          <div>
            <div className="flex justify-between mb-1">
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">{t('auth.password')}</label>
              {mode === 'login' && (
                <button type="button" onClick={() => switchTo('reset')} className="text-sm text-blue-600 hover:underline">{tx('Forgot password?')}</button>
              )}
            </div>
            <PasswordInput id="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password}
              onChange={e => setPassword(e.target.value)} required minLength={mode === 'signup' ? 8 : undefined} />
            {mode === 'signup' && <p className="text-xs text-gray-500 mt-1">{tx('At least 8 characters')}</p>}
          </div>
        )}
        <button type="submit" disabled={busy} className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50">
          {busy ? t('auth.pleaseWait') : labels[1]}
        </button>
      </form>

      <div className="mt-6 text-center">
        {mode === 'login' ? (
          <button onClick={() => switchTo('signup')} className="text-sm text-blue-600 hover:underline">{t('auth.noAccount')}</button>
        ) : (
          <button onClick={() => switchTo('login')} className="text-sm text-blue-600 hover:underline inline-flex items-center gap-1">
            <ArrowLeft className={`h-4 w-4 ${isRTL ? 'rotate-180' : ''}`} /> {tx('Back to sign in')}
          </button>
        )}
      </div>
    </AuthCard>
  )
}
