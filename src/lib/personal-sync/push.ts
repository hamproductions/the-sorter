import { byteLength, hashOf, merge } from './merge'
import { ageOf, agreed, dequeue, keyOf, splitKey, type Known, type Queued, type Staged } from './records'
import type { Collection, Json, SyncStore, Write } from './types'

const BATCH_BYTES = 1_500_000
const BATCH_RECORDS = 200
const RECORD_BYTES = 4_000_000

/** `origin` goes along after the server was restored: the version this device's record had before. */
type Change = { collection: string; id: string; base_version?: number | null; origin?: number; content?: Json; deleted?: true; aside?: true; title?: string }
type Result =
  | { status: 'accepted'; version: number }
  | { status: 'conflict'; version: number; deleted: boolean; stored?: number }
  | { status: 'refused'; reason: string }
type Prepared = { key: string; change?: Change; aside?: Change; finish(version: number): Write[]; refuse(reason: string): Write[] }
type ServerRecord = { collection: string; id: string; version: number; origin?: number | null; deleted: boolean; content: Json }
type Ask = <T>(action: 'push' | 'fetch', body: Json) => Promise<T>
type Collections = Record<string, Collection>

const originOf = (known: Known | undefined, staged?: Staged) =>
  (known?.restored ? { origin: Math.max(known.version, staged ? ageOf(staged) : 0) } : {})

async function baseOf(ask: Ask, collection: string, known: Known | undefined) {
  if (!known || known.base !== undefined || known.hash === null) return known?.base
  const { records } = await ask<{ records: ServerRecord[] }>('fetch', { collection, version: known.version })
  return records[0]?.content ?? undefined
}

function prepareDeletion(key: string, queued: Queued, known: Known | undefined, staged: Staged | undefined): Prepared {
  const [collection, id] = splitKey(key)
  const refuse = () => []
  const isNewer = staged !== undefined && known?.restored === true && known.version > ageOf(staged)
  if (staged && !isNewer) {
    return { key, refuse, finish: () => [
      dequeue(key, queued.mark),
      ...(staged.deleted ? [
        { table: 'known', key, value: { version: staged.version, hash: null } satisfies Known } as const,
        { table: 'staged', key, value: undefined } as const
      ] : [])
    ] }
  }
  return {
    key, refuse,
    change: { collection, id, base_version: staged?.version ?? known?.version, deleted: true, ...originOf(known, staged) },
    finish: (version) => [
      dequeue(key, queued.mark),
      { table: 'known', key, value: { version, hash: null } satisfies Known },
      { table: 'staged', key, value: undefined }
    ]
  }
}

async function prepare(store: SyncStore, collections: Collections, ask: Ask, now: number, key: string, queued: Queued): Promise<Prepared> {
  const [name, id] = splitKey(key)
  const collection = collections[name]
  const known = await store.get<Known>('known', key)
  const staged = await store.get<Staged>('staged', key)
  const mine = await collection.read(id)
  const drop: Prepared = { key, finish: () => [dequeue(key, queued.mark)], refuse: () => [] }
  if (mine === undefined) return queued.deleted ? prepareDeletion(key, queued, known, staged) : drop

  const hash = hashOf(mine)
  if (known?.hash === hash && !known.restored) return drop

  const firstMeeting = !known || known.hash === null
  const isNewer = staged !== undefined && known?.restored === true && known.version > ageOf(staged)
  if (known?.hash === hash && staged?.deleted && !isNewer) {
    // Nothing was changed here since the last sync, so the deletion holds and is carried out next.
    const { restored: _restored, ...settled } = known
    return { ...drop, finish: () => [{ table: 'known', key, value: settled }, dequeue(key, queued.mark)] }
  }
  const title = collection.title?.(id, mine)
  const merged = staged && !staged.deleted && !isNewer
    ? merge(known?.hash === hash ? mine : await baseOf(ask, name, known), mine, staged.content, firstMeeting ? 'theirs' : 'mine', collection.rule?.(id))
    : { value: mine, dropped: false }
  const isWhole = hashOf(merged.value) === hash
  const isTheirs = staged !== undefined && !staged.deleted && hashOf(merged.value) === hashOf(staged.content)
  return {
    key,
    change: isTheirs ? undefined : { collection: name, id, base_version: staged?.version ?? known?.version, content: merged.value, title, ...originOf(known, staged) },
    aside: merged.dropped ? { collection: name, id, content: mine, aside: true, title } : undefined,
    // The merged version contains what is here, but is not what is here. The next merge has to start from what is here.
    finish: (version) => [
      { table: 'known', key, value: { ...agreed(collection, version, mine, !isWhole || collection.keepBase !== false), sentAt: now } },
      { table: 'staged', key, value: isWhole ? undefined : { version, deleted: false, content: merged.value } satisfies Staged },
      dequeue(key, queued.mark)
    ],
    refuse: (reason) => [{ table: 'queue', key, value: { ...queued, refused: reason } satisfies Queued, when: queued.mark }]
  }
}

export async function fetchContents(ask: Ask, wanted: string[]) {
  const found: ServerRecord[] = []
  const byCollection = new Map<string, string[]>()
  for (const key of wanted) {
    const [collection, id] = splitKey(key)
    byCollection.set(collection, [...(byCollection.get(collection) ?? []), id])
  }
  for (const [collection, ids] of byCollection) {
    let rest = ids
    while (rest.length) {
      const { records, later } = await ask<{ records: ServerRecord[]; later: string[] }>('fetch', { collection, ids: rest.slice(0, 100) })
      found.push(...records)
      rest = [...later, ...rest.slice(100)]
    }
  }
  return found
}

export const stage = (records: ServerRecord[]): Write[] =>
  records.map(({ collection, id, version, origin, deleted, content }) => ({ table: 'staged', key: keyOf(collection, id), value: { version, origin, deleted, content } satisfies Staged }))

const sizeOf = (change: Change | undefined) => (change?.content === undefined ? 0 : byteLength(JSON.stringify(change.content)))

/** Sends everything in the queue. A conflict is fetched, merged and sent again, so another device can only delay this, not lose it. */
export async function pushQueue(store: SyncStore, collections: Collections, ask: Ask, now: number, urgent: boolean, onProgress: (done: number, total: number) => void) {
  const order = Object.keys(collections)
  const placeOf = (key: string) => order.indexOf(splitKey(key)[0])
  const isEarly = async (key: string) => {
    const every = urgent ? undefined : collections[splitKey(key)[0]].every
    const known = every === undefined ? undefined : await store.get<Known>('known', key)
    return every !== undefined && known !== undefined && !known.restored && now - (known.sentAt ?? 0) < every
  }
  let done = 0
  for (let round = 0; round < 6; round++) {
    const waiting: Array<[string, Queued]> = []
    for (const [key, entry] of await store.list<Queued>('queue')) {
      if (!entry.refused && placeOf(key) >= 0 && !await isEarly(key)) waiting.push([key, entry])
    }
    waiting.sort(([left], [right]) => placeOf(left) - placeOf(right))
    if (!waiting.length) return
    let batch: Prepared[] = []
    let bytes = 0
    const flush = async () => {
      const changes = batch.flatMap(({ aside, change }) => [aside, change].filter((entry) => entry !== undefined))
      const { results } = changes.length ? await ask<{ results: Result[] }>('push', { changes }) : { results: [] }
      const conflicts: string[] = []
      const writes: Write[] = []
      let index = 0
      for (const prepared of batch) {
        if (prepared.aside) index += 1
        const result = prepared.change ? results[index++] : undefined
        if (result?.status === 'refused') writes.push(...prepared.refuse(result.reason))
        else if (result?.status === 'conflict') {
          conflicts.push(prepared.key)
          // An earlier send of the same content did arrive. What came after it was made by someone who saw it.
          if (result.stored !== undefined) writes.push(...prepared.finish(result.stored))
        } else writes.push(...prepared.finish(result?.version ?? (await store.get<Staged>('staged', prepared.key))?.version ?? 0))
      }
      await store.write(writes)
      if (conflicts.length) await store.write(stage(await fetchContents(ask, conflicts)))
      done += batch.length - conflicts.length
      onProgress(done, done + Math.max(0, waiting.length - done))
      batch = []
      bytes = 0
    }
    for (const [key, queued] of waiting) {
      const prepared = await prepare(store, collections, ask, now, key, queued)
      const [size, asideSize] = [sizeOf(prepared.change), sizeOf(prepared.aside)]
      if (Math.max(size, asideSize) > RECORD_BYTES) {
        await store.write(prepared.refuse(`${splitKey(key)[1]} is too large to sync`))
        continue
      }
      if (batch.length && (bytes + size + asideSize > BATCH_BYTES || batch.length >= BATCH_RECORDS)) await flush()
      batch.push(prepared)
      bytes += size + asideSize
    }
    if (batch.length) await flush()
  }
}
