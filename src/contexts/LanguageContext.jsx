import { createContext, useContext, useState, useEffect } from 'react'
import en from '../translations/en.json'
import ar from '../translations/ar.json'
import { setLanguage } from '../lib/i18n'
import { isNative } from '../lib/native'

const translations = { en, ar }
const LanguageContext = createContext(null)

// On first use the app follows the phone's language; the website starts in English.
function initialLanguage() {
  const lang = localStorage.getItem('lang') ?? (isNative ? navigator.language : 'en')
  return lang.startsWith('ar') ? 'ar' : 'en'
}

const lookup = (lang, path) => path.split('.').reduce((value, key) => value?.[key], translations[lang])

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(initialLanguage)
  setLanguage(lang) // before children render, so tx() already uses it

  useEffect(() => {
    localStorage.setItem('lang', lang)
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    document.documentElement.lang = lang
  }, [lang])

  const t = path => lookup(lang, path) || lookup('en', path) || path
  const toggleLang = () => setLang(prev => (prev === 'en' ? 'ar' : 'en'))

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t, isRTL: lang === 'ar' }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  if (!context) throw new Error('useLanguage must be used within LanguageProvider')
  return context
}
