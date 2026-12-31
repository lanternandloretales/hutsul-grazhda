import { deviceStore } from './telegram'

let database: Promise<IDBDatabase> | undefined
function openDatabase() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('grazhda', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('saves')
    request.onerror = request.onblocked = () => reject()
    request.onsuccess = () => resolve(request.result)
  })
}
async function local(key: string, value?: string) {
  const db = await openDatabase()
  return new Promise<string | undefined>((resolve, reject) => {
    const tx = db.transaction('saves', value ? 'readwrite' : 'readonly')
    const store = tx.objectStore('saves')
    const request = value ? store.put(value, key) : store.get(key)
    tx.oncomplete = () => resolve(value ?? request.result)
    tx.onabort = () => reject(tx.error)
  })
}
function device(key: string, value?: string) {
  return new Promise<string | undefined>((resolve, reject) => {
    const store = deviceStore()
    if (!store) return resolve(undefined)
    const name = key.replaceAll('.', '_')
    if (value) store.setItem(name, value, (err, ok) => err || ok === false ? reject(err) : resolve(value))
    else store.getItem(name, (err, raw) => err ? reject(err) : resolve(raw ?? undefined))
  })
}

async function bounded(task: Promise<string | undefined>) {
  let timeout: number | undefined
  try {
    return await Promise.race([task, new Promise<undefined>(resolve => {
      timeout = window.setTimeout(resolve, 1500)
    })])
  } catch { return undefined }
  finally { window.clearTimeout(timeout) }
}

const pending = new Map<string, Promise<string | undefined>>()
const fallback = new Map<string, string>()
export function read(key: string) {
  if (fallback.has(key)) return fallback.get(key)!
  try { return localStorage.getItem(key) } catch { return null }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); fallback.delete(key); return true }
  catch { fallback.set(key, value); return false }
}
export function persist(key: string, value: string) {
  if (typeof window === 'undefined') return localStorage.setItem(key, value)
  const saved = write(key, value)
  const idb = bounded(local(key, value))
  const native = Promise.resolve(pending.get(key)).then(() => bounded(device(key, value)))
  pending.set(key, native)
  if (!saved) void Promise.all([idb,native]).then(results => {
    if (!results.some(Boolean)) window.dispatchEvent(new Event('storagefailure'))
  })
}

// A malformed or partial copy must never supersede a playable save.
export async function reconcile(key: string, timestamp: (raw: string) => number) {
  const [idb, native] = await Promise.all([bounded(local(key)), bounded(device(key))])
  const primary = read(key)
  let newest = -1, winner: string | undefined
  for (const raw of [primary, idb, native]) {
    if (!raw) continue
    try {
      const date = timestamp(raw)
      if (date > newest) { newest = date; winner = raw }
    } catch { /* skip invalid copy */ }
  }
  if (winner) {
    if (primary !== winner) write(key, winner)
    if (idb !== winner) void bounded(local(key, winner))
    if (native !== winner) pending.set(key, bounded(device(key, winner)))
  }
  return newest
}
