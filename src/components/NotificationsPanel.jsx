import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { Bell, X, Info, AlertTriangle, CheckCircle, AlertCircle } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useEscape } from '../hooks/useEscape'
import { timeAgo } from '../lib/dates'
import { tx } from '../lib/i18n'

const typeIcons = {
  info: Info,
  warning: AlertTriangle,
  success: CheckCircle,
  danger: AlertCircle
}

const typeColors = {
  info: 'bg-blue-50 text-blue-600',
  warning: 'bg-yellow-50 text-yellow-600',
  success: 'bg-green-50 text-green-600',
  danger: 'bg-red-50 text-red-600'
}

async function fetchNotifications(userId) {
  const { data } = await supabase.from('notifications').select('*')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(50)
  return data
}

export default function NotificationsPanel() {
  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const unreadCount = notifications.filter(n => !n.is_read).length
  const { user } = useAuth()
  const navigate = useNavigate()
  useEscape(open, () => setOpen(false))

  useEffect(() => {
    let active = true
    async function load() {
      if (document.hidden) return
      const rows = await fetchNotifications(user.id)
      if (active && rows) setNotifications(rows)
    }
    load()
    const interval = setInterval(load, 30000)
    document.addEventListener('visibilitychange', load)
    window.addEventListener('rentmanager:notifications', load)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', load)
      window.removeEventListener('rentmanager:notifications', load)
    }
  }, [user.id])

  async function markAsRead(id) {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id)
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
  }

  async function markAllRead() {
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false)
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
  }

  function handleClick(notification) {
    if (!notification.is_read) markAsRead(notification.id)
    if (notification.link) {
      navigate(notification.link)
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={tx('Notifications')} className="relative p-2 hover:bg-gray-100 rounded-lg">
        <Bell className="h-5 w-5 text-gray-500" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed inset-x-2 top-[calc(3.5rem+var(--safe-top))] sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-96 bg-white rounded-xl shadow-2xl border border-gray-200 z-50 max-h-[70vh] flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-800">{tx('Notifications')}</h3>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button onClick={markAllRead} className="text-xs text-blue-600 hover:text-blue-700 font-medium">
                    {tx('Mark all as read')}
                  </button>
                )}
                <button onClick={() => setOpen(false)} aria-label={tx('Close')} className="p-1 hover:bg-gray-100 rounded-lg">
                  <X className="h-4 w-4 text-gray-400" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1">
              {notifications.length === 0 ? (
                <div className="py-8 text-center text-gray-400 text-sm">
                  No notifications yet
                </div>
              ) : (
                notifications.map(n => {
                  const Icon = typeIcons[n.type] || Info
                  return (
                    <button
                      type="button"
                      key={n.id}
                      onClick={() => handleClick(n)}
                      className={`w-full text-start flex items-start gap-3 px-4 py-3 border-b border-gray-50 cursor-pointer hover:bg-gray-50 transition-colors ${!n.is_read ? 'bg-blue-50' : ''}`}
                    >
                      <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${typeColors[n.type] || typeColors.info}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className={`text-sm font-medium truncate ${!n.is_read ? 'text-gray-900' : 'text-gray-600'}`}>
                            {tx(n.title)}
                          </p>
                          {!n.is_read && <div className="w-2 h-2 bg-blue-500 rounded-full shrink-0" />}
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
                        <p className="text-[10px] text-gray-400 mt-1">{timeAgo(n.created_at)}</p>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
