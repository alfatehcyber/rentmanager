import { Building2, Globe } from 'lucide-react'
import { useLanguage } from '../contexts/LanguageContext'

export default function AuthCard({ title, children }) {
  const { t, lang, toggleLang } = useLanguage()
  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-900 px-4 py-8">
      <div className="w-full max-w-md">
        <div className="flex justify-end mb-4">
          <button onClick={toggleLang} className="flex items-center gap-1.5 px-3 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-slate-100 text-sm transition-colors">
            <Globe className="h-4 w-4" />
            <span>{lang === 'en' ? 'العربية' : 'English'}</span>
          </button>
        </div>
        <div className="text-center mb-6 sm:mb-8">
          <div className="inline-flex items-center justify-center h-14 w-14 bg-blue-600 rounded-2xl mb-3">
            <Building2 className="h-7 w-7 text-slate-50" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-50">{t('app.name')}</p>
          <p className="text-slate-400 text-sm mt-1">{t('app.subtitle')}</p>
        </div>
        <div className="bg-white rounded-2xl shadow-xl p-5 sm:p-8">
          <h1 className="text-lg sm:text-xl font-semibold text-gray-800 mb-5">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  )
}
