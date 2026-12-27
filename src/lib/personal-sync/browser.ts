import { entryCollection, type EntryOptions, type TextStorage } from './stored'
import type { Json, Platform, SyncStore, Table, Write } from './types'

const TABLES: Table[] = ['known', 'staged', 'queue', 'meta']

const finished = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

export function indexedDbStore(name: string): SyncStore {
  let opening: Promise<IDBDatabase> | undefined
  const open = () => {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 1)
      request.onupgradeneeded = () => { for (const table of TABLES) request.result.createObjectStore(table) }
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close()
        request.result.onclose = () => { opening = undefined }
        resolve(request.result)
      }
      request.onerror = () => {
        opening = undefined
        reject(request.error)
      }
    })
    return opening
  }
  return {
    async get<T>(table: Table, key: string) {
      return finished<T | undefined>((await open()).transaction(table).objectStore(table).get(key))
    },
    async list<T>(table: Table, prefix = '') {
      const records = (await open()).transaction(table).objectStore(table)
      const range = prefix ? IDBKeyRange.bound(prefix, `${prefix}\uffff`) : undefined
      const [keys, values] = await Promise.all([finished(records.getAllKeys(range)), finished<T[]>(records.getAll(range))])
      return keys.map((key, index): [string, T] => [String(key), values[index]])
    },
    async write(changes: Write[]) {
      if (!changes.length) return
      const transaction = (await open()).transaction(TABLES, 'readwrite')
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve()
        transaction.onabort = () => reject(transaction.error)
      })
      for (const { table, key, value, when } of changes) {
        const entries = transaction.objectStore(table)
        const apply = () => { if (value === undefined) entries.delete(key); else entries.put(value, key) }
        if (when === undefined) apply()
        else {
          const current = entries.get(key) as IDBRequest<{ mark: string } | undefined>
          current.onsuccess = () => { if ((current.result?.mark ?? null) === when) apply() }
        }
      }
      await done
    }
  }
}

export function browserPlatform(app: string, token?: () => string | undefined, server = ''): Platform {
  return {
    store: indexedDbStore(`personal-sync:${app}`),
    async send(action, body) {
      const bearer = token?.()
      const response = await fetch(`${server}/api/personal/sync/${app}/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
        credentials: bearer ? 'omit' : 'same-origin',
        body: JSON.stringify(body)
      })
      return { status: response.status, body: await response.json().catch(() => null) as Json }
    },
    now: () => Date.now(),
    newId: () => Array.from(crypto.getRandomValues(new Uint32Array(3)), (part) => part.toString(36)).join(''),
    later(milliseconds, task) {
      const timer = setTimeout(task, milliseconds)
      return () => clearTimeout(timer)
    },
    onWake(task) {
      window.addEventListener('online', task)
      document.addEventListener('visibilitychange', task)
      return () => {
        window.removeEventListener('online', task)
        document.removeEventListener('visibilitychange', task)
      }
    },
    async openWindow(task) {
      const name = `personal-open:${app}`
      if (!navigator.locks) return task(true)
      const wasOnly = await navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
        if (lock) await task(true)
        return lock !== null
      })
      if (!wasOnly) await task(false)
      await new Promise<void>((opened, failed) => {
        navigator.locks.request(name, { mode: 'shared' }, () => {
          opened()
          return new Promise<never>(() => undefined)
        }).catch(failed)
      })
    },
    async alone(task) {
      if (!navigator.locks) {
        await task()
        return true
      }
      return navigator.locks.request(`personal-sync:${app}`, { ifAvailable: true }, async (lock) => {
        if (!lock) return false
        await task()
        return true
      })
    }
  }
}

const put = (key: string, text: string | null) => {
  if (text === null) localStorage.removeItem(key)
  else localStorage.setItem(key, text)
}

/** localStorage for data the app only reads at its start. */
export const quietStorage: TextStorage = { keys: () => Object.keys(localStorage), get: (key) => localStorage.getItem(key), set: put }

/** localStorage for data the app follows while it runs: it is told like another window would be. */
export const liveStorage: TextStorage = {
  ...quietStorage,
  set(key, text) {
    put(key, text)
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: text, storageArea: localStorage }))
  }
}

export const localStorageCollection = (options: Omit<EntryOptions, 'storage'>) =>
  entryCollection({ ...options, mark: `personal-sync:${options.mark}`, storage: options.live ? liveStorage : quietStorage })
