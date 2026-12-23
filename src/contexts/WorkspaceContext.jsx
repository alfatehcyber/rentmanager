import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase, unwrap } from '../lib/supabase'
import { isWorkspace } from '../lib/workspace'
import { useAuth } from './AuthContext'

// Which version of the app this account uses: { mode, size }, or null before the first choice.
// It is kept with the sign-in account, so it follows the user to other devices, and on the device,
// so it can be chosen and used without internet.
const WorkspaceContext = createContext(null)

const key = userId => `rentmanager-workspace-${userId}`
const write = (userId, value) => localStorage.setItem(key(userId), JSON.stringify(value))
function read(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(key(userId)))
    return isWorkspace(saved) ? saved : null
  } catch {
    return null
  }
}

// Uploads a choice the server does not have yet, or else takes over the choice of another device.
async function exchange(userId) {
  const before = read(userId)
  const { user } = unwrap(await (before?.unsaved
    ? supabase.auth.updateUser({ data: { workspace: { mode: before.mode, size: before.size } } })
    : supabase.auth.getUser()))
  const latest = user?.user_metadata?.workspace
  const chosenMeanwhile = JSON.stringify(read(userId)) !== JSON.stringify(before)
  if (user?.id === userId && isWorkspace(latest) && !chosenMeanwhile) write(userId, { mode: latest.mode, size: latest.size })
}

export function WorkspaceProvider({ children }) {
  const { user } = useAuth()
  const [, setRevision] = useState(0)
  const userId = user?.id
  const refresh = useCallback(() => setRevision(n => n + 1), [])

  const upload = useCallback(async () => {
    if (!userId || !navigator.onLine) return
    await exchange(userId).catch(err => console.error('Saving the chosen version failed', err))
    refresh()
  }, [userId, refresh])

  useEffect(() => {
    upload()
    window.addEventListener('online', upload)
    return () => window.removeEventListener('online', upload)
  }, [upload])

  const saved = userId ? read(userId) : null
  const fromAccount = user?.user_metadata?.workspace
  const { mode, size } = saved || (isWorkspace(fromAccount) ? fromAccount : {})

  const value = useMemo(() => ({
    workspace: mode ? { mode, size } : null,
    simple: mode === 'simple',
    choose(next) {
      write(userId, { ...next, unsaved: true })
      refresh()
      upload()
    }
  }), [mode, size, userId, refresh, upload])

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext)
  if (!context) throw new Error('useWorkspace must be used within WorkspaceProvider')
  return context
}
