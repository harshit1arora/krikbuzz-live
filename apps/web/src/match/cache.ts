import { pageSchema, merge, type Ball } from './model'
type MatchId = 'demo' | 'practice'
let database: Promise<IDBDatabase> | undefined
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('krikbuzz-public', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('history')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close()
        database = undefined
      }
      resolve(req.result)
    }
  }))
}
export function readRows(rows: unknown): Ball[] {
  const parsed = pageSchema.safeParse({ balls: rows })
  return parsed.success ? parsed.data.balls.slice(-200) : []
}
const range = (id: MatchId) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
export async function cachedHistory(id: MatchId) {
  const db = await open()
  return new Promise<Ball[]>((resolve, reject) => {
    const r = db.transaction('history').objectStore('history').getAll(range(id))
    r.onsuccess = () => resolve(readRows(r.result))
    r.onerror = () => reject(r.error)
  })
}
export async function remember(id: MatchId, rows: Ball[]) {
  if (!rows.length) return
  const db = await open()
  return new Promise<void>((resolve, reject) => {
    // Transactions serialize writes across tabs. Preserve enrichment on a stale replay.
    const tx = db.transaction('history', 'readwrite')
    const store = tx.objectStore('history')
    for (const b of rows) {
      const key = [id, b.seq]
      const old = store.get(key)
      old.onsuccess = () => store.put(old.result ? merge([old.result], [b])[0] : b, key)
    }
    // Every read callback queues its put ahead of this final key scan.
    const marker = store.count(range(id))
    marker.onsuccess = () => {
      const keys = store.getAllKeys(range(id))
      keys.onsuccess = () => {
        for (const key of keys.result.slice(0, -200)) store.delete(key)
      }
    }
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
