import { useSyncExternalStore } from 'react'
import { getState, subscribe } from '../lib/sync'

// The account's data on this device and the state of its synchronisation.
export const useSync = () => useSyncExternalStore(subscribe, getState)
