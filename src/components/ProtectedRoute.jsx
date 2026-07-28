import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

export default function ProtectedRoute({ children, requiredRole }) {
  const { user, profile, loading, refreshProfile } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-500 text-sm">Loading...</p>
        </div>
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  if (requiredRole) {
    const userRole = profile?.role || 'user'
    const roleLevels = { super_admin: 100, admin: 50, manager: 30, staff: 20, user: 10 }
    if ((roleLevels[userRole] || 0) < (roleLevels[requiredRole] || 0)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <div className="text-center p-8">
            <div className="text-6xl mb-4">&#128274;</div>
            <h1 className="text-2xl font-bold text-gray-800 mb-2">Access Denied</h1>
            <p className="text-gray-500">You don't have permission to access this page.</p>
            <p className="text-sm text-gray-400 mt-1">Required role: {requiredRole} | Your role: {userRole}</p>
            <button
              onClick={() => refreshProfile()}
              className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium"
            >
              Refresh Profile
            </button>
          </div>
        </div>
      )
    }
  }

  return children
}
