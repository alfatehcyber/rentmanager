import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { Building2, Eye, EyeOff, Globe, Mail, Lock, ArrowLeft } from 'lucide-react'
import toast from 'react-hot-toast'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [mode, setMode] = useState('login')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login, signup, resetPassword } = useAuth()
  const { t, lang, toggleLang } = useLanguage()
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (mode === 'signup') {
        await signup(email, password, fullName)
        toast.success('Account created! Check your email for verification link.')
        setMode('login')
        setPassword('')
        setLoading(false)
        return
      }
      if (mode === 'reset') {
        await resetPassword(email)
        toast.success('Password reset email sent! Check your inbox.')
        setMode('login')
        setLoading(false)
        return
      }
      await login(email, password)
      toast.success('Welcome back!')
      navigate('/')
    } catch (err) {
      const msg = err.message || t('auth.authFailed')
      setError(msg)
      toast.error(msg)
    }
    setLoading(false)
  }

  const titles = {
    login: t('auth.loginTitle'),
    signup: t('auth.signupTitle'),
    reset: lang === 'en' ? 'Reset Password' : 'إعادة تعيين كلمة المرور'
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 px-4 py-8">
      <div className="w-full max-w-md">
        <div className="flex justify-end mb-4">
          <button onClick={toggleLang} className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-white text-sm transition-colors">
            <Globe className="h-4 w-4" />
            <span>{lang === 'en' ? 'العربية' : 'English'}</span>
          </button>
        </div>

        <div className="text-center mb-6 sm:mb-8">
          <div className="inline-flex items-center justify-center h-14 w-14 sm:h-16 sm:w-16 bg-blue-600 rounded-2xl mb-3 sm:mb-4">
            <Building2 className="h-7 w-7 sm:h-8 sm:w-8 text-white" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">{t('app.name')}</h1>
          <p className="text-slate-400 text-sm mt-1">{t('app.subtitle')}</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-5 sm:p-8">
          {mode !== 'login' && (
            <button onClick={() => { setMode('login'); setError('') }} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-4">
              <ArrowLeft className="h-4 w-4" /> {t('auth.login')}
            </button>
          )}

          <h2 className="text-lg sm:text-xl font-semibold text-gray-800 mb-5 sm:mb-6">{titles[mode]}</h2>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
              {error}
            </div>
          )}

          {mode === 'reset' && (
            <div className="mb-4 p-3 bg-blue-50 border border-blue-200 text-blue-700 rounded-lg text-sm flex items-start gap-2">
              <Mail className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{lang === 'en' ? 'Enter your email address and we will send you a link to reset your password.' : 'أدخل بريدك الإلكتروني وسنرسل لك رابطاً لإعادة تعيين كلمة المرور.'}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('auth.fullName')}</label>
                <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" required />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('auth.email')}</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" required />
            </div>

            {mode !== 'reset' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('auth.password')}</label>
                <div className="relative">
                  <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none pr-10"
                    required minLength={6} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex justify-end">
                <button type="button" onClick={() => { setMode('reset'); setError('') }}
                  className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1">
                  <Lock className="h-3.5 w-3.5" /> {lang === 'en' ? 'Forgot Password?' : 'نسيت كلمة المرور؟'}
                </button>
              </div>
            )}

            <button type="submit" disabled={loading}
              className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {loading ? (
                <><div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" /> {t('auth.pleaseWait')}</>
              ) : mode === 'reset' ? (
                <><Mail className="h-4 w-4" /> {lang === 'en' ? 'Send Reset Email' : 'إرسال رابط إعادة التعيين'}</>
              ) : mode === 'signup' ? t('auth.signup') : t('auth.login')}
            </button>
          </form>

          {mode !== 'reset' && (
            <div className="mt-6 text-center">
              <button onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setError('') }}
                className="text-sm text-blue-600 hover:text-blue-700">
                {mode === 'signup' ? t('auth.hasAccount') : t('auth.noAccount')}
              </button>
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-gray-100 text-center">
            <p className="text-xs text-gray-400">
              {lang === 'en' ? 'Secured by Supabase Authentication' : 'مدعوم oleh مصادقة Supabase'}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
