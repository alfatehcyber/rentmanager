// What the app keeps on the device, in IndexedDB:
//   tables:     the last copy of each table received from the server, per account
//   operations: changes made here that the server has not confirmed yet, in order
// Each change is its own record, so two open tabs cannot overwrite each other's.
const NAME = 'rentmanager'

const result = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

let opening
function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('tables', { keyPath: ['user_id', 'table'] })
      request.result.createObjectStore('operations', { keyPath: 'seq', autoIncrement: true }).createIndex('user_id', 'user_id')
    }
    request.onsuccess = () => {
      const db = request.result
      // iOS drops the connection of an app that slept for long; the next call opens a new one.
      db.onclose = () => { opening = null }
      db.onversionchange = () => { db.close(); opening = null }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch(err => { opening = null; throw err })
  return opening
}

// Resolves only when the data is really stored.
async function transact(mode, work, retry = true) {
  const db = await open()
  let tx
  try {
    tx = db.transaction(['tables', 'operations'], mode, { durability: 'strict' })
  } catch (err) {
    if (!retry) throw err
    opening = null
    return transact(mode, work, false)
  }
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
    tx.onerror = () => reject(tx.error)
  })
  const [value] = await Promise.all([work(tx.objectStore('tables'), tx.objectStore('operations')), done])
  return value
}

const ofUser = userId => IDBKeyRange.bound([userId], [userId, []])

export async function load(userId) {
  return transact('readonly', async (tables, operations) => {
    const [rows, list] = await Promise.all([
      result(tables.getAll(ofUser(userId))), result(operations.index('user_id').getAll(userId))
    ])
    return { tables: Object.fromEntries(rows.map(r => [r.table, r.rows])), operations: list }
  })
}

export const addOperation = operation => transact('readwrite', (_, operations) => result(operations.add(operation)))
export const putOperation = operation => transact('readwrite', (_, operations) => result(operations.put(operation)))
export const removeOperation = seq => transact('readwrite', (_, operations) => result(operations.delete(seq)))

// Stores fresh tables and forgets the changes they already contain, together or not at all.
export const saveTables = (userId, tables, includedSeqs) => transact('readwrite', async (store, operations) => {
  for (const [table, rows] of Object.entries(tables)) store.put({ user_id: userId, table, rows })
  for (const seq of includedSeqs) operations.delete(seq)
})

// Sign-out: the copy goes away; changes that were never uploaded stay for the next sign-in.
export const clearTables = userId => transact('readwrite', async store => { store.delete(ofUser(userId)) })
