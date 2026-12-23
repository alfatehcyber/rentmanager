import { supabase, fetchAll } from './supabase'
import * as device from './localdb'
import { TABLES, applyCalendar, applyOperation, emptyTables, touchedTables } from './ledger'
import { newId } from './ids'
import { todayISO } from './dates'

// Keeps a copy of the account's data on the device and works on that copy.
//
// Every change is first written to the device as an operation, then sent to apply_operation() on
// the server. The server remembers the id of each operation, so an operation whose answer got lost
// is simply sent again and still counts once. An operation is
//   pending: not confirmed by the server yet
//   sent:    confirmed, but the copy on the device was not refreshed since
//   failed:  refused by the server; it waits for the user to retry or discard it
// What the pages show is the server's copy with the pending and sent operations applied on top.

const RETRY_MS = 15_000
const POLL_MS = 60_000
const FULL_MS = 5 * 60_000
const REQUEST_MS = 20_000

const initial = { userId: null, ready: false, tables: emptyTables(), offline: false, syncing: false, pending: [], failed: [], lastSyncedAt: null }

let state = initial
let base = null // the server's copy
let operations = []
let store = device
let reachable = true
let lastFull = 0
let statusDay = null
let timers = []
let starts = 0
let queue = Promise.resolve()
const listeners = new Set()
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('rentmanager') : null

export const getState = () => state
export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function set(changes) {
  state = { ...state, ...changes }
  listeners.forEach(listener => listener())
}

const isOffline = () => !navigator.onLine || !reachable

function publish(changes) {
  let tables = base
  if (base) {
    for (const op of operations) {
      if (op.status === 'failed') continue
      try {
        tables = applyOperation(tables, op)
      } catch {
        // The server decides about this one; until then it has no visible effect.
      }
    }
    tables = applyCalendar(tables, todayISO(), state.userId)
  }
  set({
    ready: Boolean(base), tables: tables || emptyTables(), offline: isOffline(),
    pending: operations.filter(op => op.status === 'pending'), failed: operations.filter(op => op.status === 'failed'), ...changes
  })
}

// Used when the browser refuses storage (some private windows): online work only.
function memoryStore() {
  let list = []
  let seq = 0
  return {
    temporary: true,
    load: async () => ({ tables: {}, operations: list }),
    addOperation: async op => { list = [...list, { ...op, seq: ++seq }]; return seq },
    putOperation: async op => { list = list.map(o => (o.seq === op.seq ? op : o)) },
    removeOperation: async id => { list = list.filter(o => o.seq !== id) },
    saveTables: async (_, __, seqs) => { list = list.filter(o => !seqs.includes(o.seq)) },
    clearTables: async () => {}
  }
}

async function reload(userId, withTables = false) {
  const saved = await store.load(userId)
  if (userId !== state.userId) return
  operations = saved.operations
  if (withTables && TABLES.every(t => saved.tables[t])) base = saved.tables
}

const announce = () => channel?.postMessage(state.userId)
channel?.addEventListener('message', async ({ data }) => {
  if (!data || data !== state.userId) return
  await reload(data, true).catch(() => {})
  if (data === state.userId) publish()
})

// ---------------------------------------------------------------- Server

class Unreachable extends Error {}

const REFUSED = /^(P0001|22...|23...|42501)$/

async function request(build) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_MS)
  try {
    const { data, error } = await build(controller.signal)
    if (error) throw error
    return data
  } catch (err) {
    if (REFUSED.test(err.code)) throw err
    throw new Unreachable(err.message, { cause: err })
  } finally {
    clearTimeout(timer)
  }
}

// Without a valid session the client would send requests as an anonymous visitor, and the server
// would refuse changes that are perfectly fine.
async function requireSession(userId) {
  if (!navigator.onLine) throw new Unreachable('offline')
  let timer
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Unreachable('session timeout')), REQUEST_MS) })
  const { data } = await Promise.race([supabase.auth.getSession(), timeout]).finally(() => clearTimeout(timer))
  if (data.session?.user.id !== userId) throw new Unreachable('no session')
}

const send = op => request(signal => supabase.rpc('apply_operation', { p_id: op.id, p_name: op.name, p_params: op.params }).abortSignal(signal))

async function download(table, userId) {
  const query = signal => supabase.from(table).select('*').eq('user_id', userId)
    .order('created_at', { ascending: false }).order('id').abortSignal(signal)
  if (table === 'notifications') return request(signal => query(signal).limit(50))
  return request(async signal => ({ data: await fetchAll(() => query(signal)) }))
}

async function push(userId) {
  let refused = false
  for (;;) {
    await reload(userId)
    const op = operations.find(o => o.status === 'pending')
    if (!op || userId !== state.userId) return refused
    await requireSession(userId)
    try {
      await send(op)
      await store.putOperation({ ...op, status: 'sent' })
    } catch (err) {
      if (err instanceof Unreachable) {
        await store.putOperation({ ...op, attempted: true })
        await reload(userId)
        throw err
      }
      refused = true
      await store.putOperation({ ...op, status: 'failed', error: err.message })
    }
  }
}

async function pull(tables, userId) {
  await requireSession(userId)
  const included = operations.filter(op => op.status === 'sent' && touchedTables(op).every(t => tables.includes(t))).map(op => op.seq)
  const rows = await Promise.all(tables.map(table => download(table, userId)))
  if (userId !== state.userId) return
  const fresh = Object.fromEntries(tables.map((table, i) => [table, rows[i]]))
  // A full device must not stop online work; the previous copy then stays on it.
  await store.saveTables(userId, fresh, included).catch(async err => {
    console.error('Saving on the device failed', err)
    for (const seq of included) await store.removeOperation(seq)
  })
  if (base || TABLES.every(t => fresh[t])) base = { ...base, ...fresh }
  await reload(userId)
}

// One at a time, across all tabs of the browser.
function exclusive(work) {
  const locked = () => (navigator.locks ? navigator.locks.request('rentmanager-sync', work) : work())
  const run = queue.then(locked, locked)
  queue = run.catch(() => {})
  return run
}

// Uploads what is waiting, then refreshes the copy: everything, or only what changed.
export function sync({ full = false, tables = [] } = {}) {
  const userId = state.userId
  if (!userId) return Promise.resolve()
  return exclusive(async () => {
    if (userId !== state.userId) return
    set({ syncing: true })
    try {
      const refused = await push(userId)
      if (full && statusDay !== todayISO()) {
        const today = todayISO()
        await request(signal => supabase.rpc('sync_rental_status', { p_today: today }).abortSignal(signal)).catch(err => {
          if (err instanceof Unreachable) throw err
          console.error('Status sync failed', err)
        })
        statusDay = today
      }
      const everything = full || refused || !base
      const wanted = everything ? TABLES
        : TABLES.filter(t => tables.includes(t) || operations.some(op => op.status === 'sent' && touchedTables(op).includes(t)))
      if (wanted.length) {
        await pull(wanted, userId)
        if (everything) lastFull = Date.now()
      }
      reachable = true
      if (userId === state.userId) publish({ syncing: false, lastSyncedAt: new Date().toISOString() })
    } catch (err) {
      if (!(err instanceof Unreachable)) console.error('Sync failed', err)
      reachable = false
      if (userId === state.userId) publish({ syncing: false })
    }
    announce()
  })
}

// ---------------------------------------------------------------- Changes

// Makes a change. Online the server checks it first, so its answer reaches the form. Offline the
// same rules are checked on the device and the change waits for the connection.
export async function run(name, params) {
  const { userId } = state
  const op = { id: newId(), user_id: userId, name, params, at: new Date().toISOString(), status: 'pending' }
  if (isOffline()) {
    if (!base) throw new Error('Connect to the internet once to load your data on this device.')
    if (store.temporary) throw new Error('This browser cannot save data on the device, so changes need internet.')
    applyOperation(state.tables, op)
    await store.addOperation(op)
    await reload(userId)
    publish()
    announce()
    if (navigator.onLine) sync()
    return state.tables
  }

  const seq = await store.addOperation(op)
  await sync()
  const mine = operations.find(o => o.seq === seq)
  if (mine?.status === 'failed') {
    await drop(mine)
    throw new Error(mine.error)
  }
  // The connection broke before this change was sent, so nothing speaks against checking it here.
  if (mine?.status === 'pending' && !mine.attempted) {
    const others = operations
    operations = operations.filter(o => o.seq !== seq)
    publish()
    try {
      applyOperation(state.tables, op)
    } catch (err) {
      await drop(mine)
      throw err
    }
    operations = others
    publish()
  }
  return state.tables
}

async function drop(op) {
  await store.removeOperation(op.seq)
  await reload(op.user_id)
  publish()
  announce()
}

export const discard = drop

export async function retry(op) {
  await store.putOperation({ ...op, status: 'pending', error: undefined })
  await reload(op.user_id)
  publish()
  await sync()
}

// ---------------------------------------------------------------- Life cycle

function onVisible() {
  if (!document.hidden) sync({ full: Date.now() - lastFull > POLL_MS })
}
function onOnline() {
  reachable = true
  publish()
  sync({ full: true })
}
const onOffline = () => publish()

function tick() {
  if (document.hidden && !operations.some(op => op.status === 'pending')) return
  if (Date.now() - lastFull > FULL_MS) sync({ full: true })
  else sync({ tables: ['notifications'] })
}

export async function start(userId) {
  stop()
  const current = ++starts
  reachable = true
  set({ ...initial, userId, offline: !navigator.onLine })
  store = device
  try {
    await reload(userId, true)
  } catch (err) {
    console.error('Storage on this device is not available', err)
    store = memoryStore()
  }
  if (current !== starts) return
  publish()
  navigator.storage?.persist?.().catch(() => {}) // ask the browser not to clear the data to save space
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  timers = [setInterval(tick, POLL_MS), setInterval(() => { if (!reachable && navigator.onLine) sync({ full: true }) }, RETRY_MS)]
  sync({ full: true })
}

export function stop() {
  starts++
  timers.forEach(clearInterval)
  timers = []
  window.removeEventListener('online', onOnline)
  window.removeEventListener('offline', onOffline)
  document.removeEventListener('visibilitychange', onVisible)
  base = null
  operations = []
  lastFull = 0
  statusDay = null
  set(initial)
}

// After signing out, nobody can read the data from this device.
export async function forget(userId) {
  stop()
  await device.clearTables(userId).catch(() => {})
}
