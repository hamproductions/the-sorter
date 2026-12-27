import { hashOf } from './merge'
import type { Collection, Json, SyncStore, Write } from './types'

/**
 * What this device and the server last agreed on. `hash` is null when the record was gone.
 * `restored`: the server went back to an older copy, so the version is this device's word for how new its record is.
 */
export type Known = { version: number; hash: string | null; base?: Json; restored?: true; sentAt?: number }
export type Staged = { version: number; origin?: number | null; deleted: boolean; content: Json }
export type Queued = { mark: string; deleted?: true; refused?: string }

export const keyOf = (collection: string, id: string) => `${collection}\n${id}`
export const splitKey = (key: string): [string, string] => {
  const cut = key.indexOf('\n')
  return [key.slice(0, cut), key.slice(cut + 1)]
}

/** How new a server record is, in the numbering used before the server was restored. */
export const ageOf = ({ origin, version }: Staged) => origin ?? version

export const agreed = (collection: Collection, version: number, content: Json, keepBase = collection.keepBase !== false): Known => ({
  version, hash: hashOf(content), ...(keepBase ? { base: content } : {})
})

/** Leaves the queue entry alone when the app changed the record again in the meantime. */
export const dequeue = (key: string, mark: string): Write => ({ table: 'queue', key, value: undefined, when: mark })

type Outcome = 'written' | 'waiting' | 'unsent' | 'same'

async function parentStays(store: SyncStore, parent: Collection, parentKey: string) {
  const [, id] = splitKey(parentKey)
  const current = await parent.read(id)
  if (current === undefined) return false
  if (!(await store.get<Staged>('staged', parentKey))?.deleted) return true
  return (await store.get<Known>('known', parentKey))?.hash !== hashOf(current)
}

/** Writes a newer server copy into the app when nothing on this device would be lost by it. */
export async function settle(store: SyncStore, collections: Record<string, Collection>, key: string, atStart: boolean): Promise<Outcome> {
  const staged = await store.get<Staged>('staged', key)
  if (!staged) return 'same'
  const known = await store.get<Known>('known', key)
  const queued = await store.get<Queued>('queue', key)
  const [name, id] = splitKey(key)
  const collection = collections[name]
  const gone: Known = { version: staged.version, hash: null }
  if (staged.deleted && collection.partOf && await parentStays(store, collections[collection.partOf], keyOf(collection.partOf, id))) {
    await store.write([{ table: 'known', key, value: gone }, { table: 'staged', key, value: undefined }])
    return 'unsent'
  }
  const stagedHash = staged.deleted ? null : hashOf(staged.content)
  let outcome = 'same' as Outcome
  const answer = await collection.replace(id, (current) => {
    const currentHash = current === undefined ? null : hashOf(current)
    if (currentHash === stagedHash) {
      outcome = 'same'
      return undefined
    }
    const isNewer = known?.restored === true && known.version > ageOf(staged)
    if (current !== undefined && (isNewer || currentHash !== known?.hash)) {
      outcome = 'unsent'
      return undefined
    }
    if (collection.live === false && !atStart) {
      outcome = 'waiting'
      return undefined
    }
    outcome = 'written'
    return staged.deleted ? { remove: true } : { write: staged.content }
  })
  if (answer === 'not yet') return 'waiting'
  if (outcome === 'waiting' || outcome === 'unsent') return outcome
  await store.write([
    { table: 'known', key, value: staged.deleted ? gone : agreed(collection, staged.version, staged.content) },
    { table: 'staged', key, value: undefined },
    ...(queued?.deleted ? [dequeue(key, queued.mark)] : [])
  ])
  return outcome
}
