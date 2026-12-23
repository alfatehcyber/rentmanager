import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useSync } from '../hooks/useSync'
import LogoutDialog from './LogoutDialog'

export default function LogoutButton({ className, iconOnly = false }) {
  const { logout } = useAuth()
  const { t } = useLanguage()
  const { pending, failed } = useSync()
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <button type="button" onClick={() => (pending.length + failed.length ? setConfirming(true) : logout())}
        className={`flex items-center gap-3 rounded-lg transition-colors ${className}`} title={iconOnly ? t('nav.logout') : undefined}>
        <LogOut className="h-5 w-5 shrink-0" />
        {!iconOnly && <span className="text-sm">{t('nav.logout')}</span>}
      </button>
      <LogoutDialog isOpen={confirming} onClose={() => setConfirming(false)} />
    </>
  )
}
