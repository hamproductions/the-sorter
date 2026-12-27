import type { Collection, Json, Rule, RuleFor } from './types'

/** Where an app keeps its texts. `set` returns at once and tells the running app; `settled` ends when everything is written for good. */
export type TextStorage = {
  keys(): string[]
  get(key: string): string | null
  set(key: string, text: string | null): void
  settled?(): Promise<void>
}

function fromText(text: string): Json {
  try {
    const value: Json = JSON.parse(text)
    if ((value !== null && typeof value === 'object') || JSON.stringify(value) === text) return { value }
  } catch { return { text } }
  return { text }
}

const toText = (content: Json) => {
  const { text, value } = content as { text?: string; value?: Json }
  return text ?? JSON.stringify(value)
}

/** For content that only makes sense in one piece: this device wins a clash, and the account wins when the two first meet. */
export const whole = (base: Json, mine: Json, theirs: Json): Json => (base === undefined ? theirs : mine)

type Shared = {
  /** true when the app reads the entry again before each change and listens for `storage` events. */
  live?: boolean
  every?: number
  /**
   * The entry that shows this storage was not cleared since the last sync. One name for each app and collection.
   * When the app can delete all its data, take a name that goes with it, also in older versions of the app.
   */
  mark: string
  storage: TextStorage
}

function markIn({ mark }: Shared, isReadable = () => true, prepare = () => undefined as void) {
  return {
    check: () => localStorage.getItem(mark) !== null && isReadable(),
    mark: () => {
      prepare()
      localStorage.setItem(mark, '1')
    }
  }
}

export type EntryOptions = Shared & {
  /** Which entries belong to this collection. Leave out caches and anything that only makes sense on one device. */
  includes: (key: string) => boolean
  rules?: Record<string, RuleFor>
  titles?: Record<string, string>
}

/** One record for each entry. The record id is the entry's key. Changes are found by comparing, so nothing has to be reported. */
export function entryCollection(options: EntryOptions): Collection {
  const { includes, live = false, every, rules = {}, titles = {}, storage } = options
  const read = (key: string) => {
    const text = includes(key) ? storage.get(key) : null
    return text === null ? undefined : fromText(text)
  }
  const keys = () => storage.keys().filter(includes)
  return {
    live,
    every,
    unreported: markIn(options),
    ids: async () => keys(),
    entries: async () => keys().map((key): [string, Json] => [key, read(key)]),
    read: async (key) => read(key),
    async replace(key, decide) {
      if (!includes(key)) return
      const decision = decide(read(key))
      if (!decision) return
      storage.set(key, 'remove' in decision ? null : toText(decision.write))
      await storage.settled?.()
    },
    rule: (key) => {
      const rule = rules[key]
      return rule && ((path) => (path[0] === 'value' ? rule(path.slice(1)) : undefined))
    },
    title: (key) => titles[key]
  }
}

type Item = { id: string }
type ListOptions = Shared & {
  key: string
  rule?: RuleFor
  /** The place of an entry that is new here. Without it, a new one goes to the end. */
  order?: (left: Json, right: Json) => number
  title?: (item: Json) => string | undefined
}

/** One record for each object with an `id` in a list that the app keeps in one entry, so that two devices only ever clash over the same object. */
export function listCollection(options: ListOptions): Collection {
  const { key, live = false, every, rule, order, title, storage } = options
  const list = (): Item[] | undefined => {
    try {
      const value: Json = JSON.parse(storage.get(key) ?? 'null')
      if (Array.isArray(value)) return value
    } catch { return undefined }
    return undefined
  }
  const items = () => (list() ?? []).filter((item) => typeof item?.id === 'string')
  return {
    live,
    every,
    // A list that is gone or cannot be read says nothing about what the owner deleted.
    unreported: markIn(options, () => list() !== undefined, () => { if (storage.get(key) === null) storage.set(key, '[]') }),
    ids: async () => items().map(({ id }) => id),
    entries: async () => items().map((item): [string, Json] => [item.id, item]),
    read: async (id) => items().find((item) => item.id === id),
    async replace(id, decide) {
      const all = list() ?? []
      const at = all.findIndex((item) => item?.id === id)
      const decision = decide(at < 0 ? undefined : all[at])
      if (!decision) return
      const next = 'remove' in decision ? all.filter((item) => item?.id !== id)
        : at < 0 ? [...all, decision.write as Item] : all.map((item, index) => (index === at ? decision.write as Item : item))
      storage.set(key, JSON.stringify(at < 0 && order ? next.sort(order) : next))
      await storage.settled?.()
    },
    rule: () => rule,
    title: (_id, item) => title?.(item)
  }
}

type Group = {
  /** The entry that says whether there is anything. */
  first: string
  others: string[]
  /** Entries that only fit the content that was written here. They go when another device's content arrives. */
  local?: string[]
}
type GroupOptions = Shared & {
  groups: Record<string, Group>
  /** Decides a clash over the whole group, because entries of two devices do not fit together. */
  rule: (id: string) => Rule
  title?: (id: string, entries: Record<string, Json>) => string | undefined
}

/** One record for several entries that only make sense together, such as a game under way with its score and its clock. */
export function groupCollection(options: GroupOptions): Collection {
  const { groups, live = false, every, rule, title, storage } = options
  const read = (id: string): Record<string, Json> | undefined => {
    const group = groups[id]
    if (!group || storage.get(group.first) === null) return undefined
    return Object.fromEntries([group.first, ...group.others].flatMap((key) => {
      const text = storage.get(key)
      return text === null ? [] : [[key, fromText(text)]]
    }))
  }
  const ids = () => Object.keys(groups).filter((id) => read(id) !== undefined)
  return {
    live,
    every,
    unreported: markIn(options),
    ids: async () => ids(),
    entries: async () => ids().map((id): [string, Json] => [id, read(id)]),
    read: async (id) => read(id),
    async replace(id, decide) {
      const group = groups[id]
      if (!group) return
      const decision = decide(read(id))
      if (!decision) return
      const next = 'remove' in decision ? {} : decision.write as Record<string, Json>
      const changed: Array<{ key: string; before: string | null; growth: number }> = []
      try {
        for (const key of [...(group.local ?? []), ...group.others, group.first]) {
          const [before, text] = [storage.get(key), key in next ? toText(next[key]) : null]
          if (before === text) continue
          changed.push({ key, before, growth: (before?.length ?? 0) - (text?.length ?? 0) })
          storage.set(key, text)
        }
      } catch (error) {
        // Entries of two devices must never stand beside each other. What frees space goes back first, so that all of it fits again.
        for (const { key, before } of changed.sort((left, right) => left.growth - right.growth)) if (storage.get(key) !== before) storage.set(key, before)
        throw error
      }
      await storage.settled?.()
    },
    rule: (id) => (path) => (path.length === 0 ? rule(id) : undefined),
    title: (id, content) => title?.(id, content as Record<string, Json>)
  }
}

export const valueOf = (entries: Json, key: string): Json => (entries as Record<string, { value?: Json }> | undefined)?.[key]?.value
