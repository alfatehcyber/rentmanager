import { Building2, Globe } from 'lucide-react'
import WorkspaceForm from '../components/WorkspaceForm'
import { useLanguage } from '../contexts/LanguageContext'
import { tx } from '../lib/i18n'

// The first screen after signing in, until a version is chosen.
export default function Setup() {
  const { t, lang, toggleLang } = useLanguage()
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-8 pt-[calc(2rem+var(--safe-top,0px))]">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-bold text-gray-800"><Building2 className="h-6 w-6 text-blue-600" />{t('app.name')}</p>
          <button type="button" onClick={toggleLang} className="flex items-center gap-1.5 px-3 py-2 border border-gray-200 bg-white rounded-lg text-sm text-gray-700">
            <Globe className="h-4 w-4" />{lang === 'en' ? 'العربية' : 'English'}
          </button>
        </div>
        <h1 className="text-2xl font-bold text-gray-800">{tx('Which version suits you?')}</h1>
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 sm:p-6"><WorkspaceForm submitLabel={tx('Start')} /></div>
      </div>
    </main>
  )
}
