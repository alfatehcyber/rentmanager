import { Navigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { tx } from '../lib/i18n'
import Spinner from './Spinner'

export default function ProtectedRoute({ children, superAdminOnly = false }) {
  const { user, loading, isSuperAdmin } = useAuth()
  useLanguage() // re-render when the language changes

  if (loading) return <div className="min-h-screen bg-gray-50 flex items-center justify-center"><Spinner /></div>
  if (!user) return <Navigate to="/login" replace />
  if (superAdminOnly && !isSuperAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8">
        <Lock className="h-10 w-10 text-gray-400 mb-4" aria-hidden="true" />
        <h1 className="text-xl font-bold text-gray-800">{tx('Access Denied')}</h1>
        <p className="text-gray-500 text-sm mt-1">{tx('Only super admins can open this page.')}</p>
      </div>
    )
  }
  return children
}
